import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma.service';
import { RedisService } from '../../redis.service';
import { Prisma, Bill } from '@prisma/client';
import { CreateBillDto, UpdateBillDto, BillQueryDto } from './dto/bill.dto';

@Injectable()
export class BillsService {
    constructor(
        private prisma: PrismaService,
        private redis: RedisService,
    ) { }

    async create(userId: string, dto: CreateBillDto, key?: string) {
        if (key !== undefined && (typeof key !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(key))) {
            throw new BadRequestException('Invalid Idempotency-Key');
        }

        const data = {
            userId,
            name: dto.name,
            amount: dto.amount,
            currency: dto.currency || 'TRY',
            dueDate: new Date(dto.dueDate),
            frequency: dto.frequency || 'monthly',
            categoryId: dto.categoryId,
            categoryLabel: dto.categoryLabel,
            reminderDays: dto.reminderDays || 3,
            notes: dto.notes ?? null,
        };
        const bill = key
            ? await this.createWithKey(data, key)
            : await this.prisma.bill.create({ data });

        await this.invalidateAnalyticsCaches(userId);
        return bill;
    }

    private async createWithKey(data: Prisma.BillUncheckedCreateInput, key: string): Promise<Bill> {
        const fingerprint = createHash('sha256').update(JSON.stringify(data)).digest('hex');

        try {
            return await this.prisma.bill.create({
                data: { ...data, creationRequest: { create: { userId: data.userId, key, fingerprint } } },
            });
        } catch (error) {
            // The nested write rolls back the new bill if another request already claimed this key.
            if (!(error instanceof Error && 'code' in error && error.code === 'P2002')) throw error;
            const request = await this.prisma.billCreationRequest.findUnique({
                where: { userId_key: { userId: data.userId, key } },
                include: { bill: true },
            });
            if (!request) throw error;
            if (request.fingerprint !== fingerprint) {
                throw new ConflictException('Idempotency-Key already used with different bill data');
            }
            if (!request.bill) {
                throw new ConflictException('The bill created by this request has been deleted');
            }
            return request.bill;
        }
    }

    async findAll(userId: string, query: Partial<BillQueryDto> = {}) {
        const { page = 1, limit = 20, isPaid } = query;
        const skip = (page - 1) * limit;

        const where: Prisma.BillWhereInput = { userId };
        if (isPaid !== undefined) {
            where.isPaid = isPaid;
        }

        const [bills, total] = await Promise.all([
            this.prisma.bill.findMany({
                where,
                skip,
                take: limit,
                orderBy: { dueDate: 'asc' },
            }),
            this.prisma.bill.count({ where }),
        ]);

        return {
            data: bills,
            meta: {
                total,
                page,
                limit,
                totalPages: Math.ceil(total / limit),
            },
        };
    }

    async findOne(userId: string, id: string) {
        const bill = await this.prisma.bill.findFirst({
            where: { id, userId },
        });

        if (!bill) {
            throw new NotFoundException(`Bill with ID ${id} not found`);
        }

        return bill;
    }

    async update(userId: string, id: string, dto: UpdateBillDto) {
        const current = await this.findOne(userId, id);

        const updateData: Prisma.BillUpdateInput = {};
        if (dto.name) updateData.name = dto.name;
        if (dto.amount !== undefined) updateData.amount = dto.amount;
        if (dto.dueDate) {
            const dueDate = new Date(dto.dueDate);
            updateData.dueDate = dueDate;
            if (dueDate.getTime() !== current.dueDate.getTime()) updateData.recurrenceDay = null;
        }
        if (dto.frequency) {
            updateData.frequency = dto.frequency;
            if (dto.frequency !== current.frequency) updateData.recurrenceDay = null;
        }
        if (dto.categoryId) updateData.categoryId = dto.categoryId;
        if (dto.categoryLabel) updateData.categoryLabel = dto.categoryLabel;
        if (dto.reminderDays !== undefined) updateData.reminderDays = dto.reminderDays;
        if (dto.notes !== undefined) updateData.notes = dto.notes;
        if (dto.isPaid !== undefined) updateData.isPaid = dto.isPaid;

        const bill = await this.prisma.bill.update({
            where: { id },
            data: updateData,
        });

        await this.invalidateAnalyticsCaches(userId);
        return bill;
    }

    async remove(userId: string, id: string) {
        await this.findOne(userId, id); // Check existence

        const bill = await this.prisma.bill.delete({
            where: { id },
        });

        await this.invalidateAnalyticsCaches(userId);
        return bill;
    }

    async getUpcoming(userId: string, days: number = 7) {
        const now = new Date();
        const futureDate = new Date();
        futureDate.setDate(futureDate.getDate() + days);

        return this.prisma.bill.findMany({
            where: {
                userId,
                isPaid: false,
                dueDate: {
                    gte: now,
                    lte: futureDate,
                },
            },
            orderBy: { dueDate: 'asc' },
        });
    }

    async markAsPaid(userId: string, id: string) {
        const paidBill = await this.prisma.$transaction(async (tx) => {
            // Only the request that changes the unpaid row can create a successor.
            const { count } = await tx.bill.updateMany({
                where: { id, userId, isPaid: false },
                data: { isPaid: true, paidAt: new Date() },
            });

            const bill = await tx.bill.findFirst({ where: { id, userId } });
            if (!bill) {
                throw new NotFoundException(`Bill with ID ${id} not found`);
            }

            if (count === 1 && bill.frequency !== 'once') {
                await this.createNextRecurringBill(tx, bill);
            }

            return bill;
        }, { isolationLevel: 'ReadCommitted' });

        await this.invalidateAnalyticsCaches(userId);
        return paidBill;
    }

    private async createNextRecurringBill(tx: Prisma.TransactionClient, bill: Bill) {
        const nextDueDate = new Date(bill.dueDate);

        let recurrenceDay: number | null = null;
        if (bill.frequency === 'weekly') {
            nextDueDate.setUTCDate(nextDueDate.getUTCDate() + 7);
        } else if (bill.frequency === 'monthly' || bill.frequency === 'yearly') {
            recurrenceDay = bill.recurrenceDay ?? nextDueDate.getUTCDate();
            const months = bill.frequency === 'monthly' ? 1 : 12;
            nextDueDate.setUTCMonth(nextDueDate.getUTCMonth() + months, 1);

            // Move into the target month first, then clamp without losing the original day.
            const lastDay = new Date(nextDueDate);
            lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
            nextDueDate.setUTCDate(Math.min(recurrenceDay, lastDay.getUTCDate()));
        }

        return tx.bill.create({
            data: {
                userId: bill.userId,
                name: bill.name,
                amount: bill.amount,
                currency: bill.currency,
                dueDate: nextDueDate,
                recurrenceDay,
                frequency: bill.frequency,
                categoryId: bill.categoryId,
                categoryLabel: bill.categoryLabel,
                reminderDays: bill.reminderDays,
                notes: bill.notes,
                isPaid: false,
            },
        });
    }

    async getStatistics(userId: string) {
        const [totalBills, unpaidBills, totalAmount, upcomingAmount] = await Promise.all([
            this.prisma.bill.count({ where: { userId } }),
            this.prisma.bill.count({ where: { userId, isPaid: false } }),
            this.prisma.bill.aggregate({
                where: { userId },
                _sum: { amount: true },
            }),
            this.prisma.bill.aggregate({
                where: {
                    userId,
                    isPaid: false,
                    dueDate: { gte: new Date() },
                },
                _sum: { amount: true },
            }),
        ]);

        return {
            totalBills,
            unpaidBills,
            totalAmount: totalAmount._sum.amount || 0,
            upcomingAmount: upcomingAmount._sum.amount || 0,
        };
    }

    private async invalidateAnalyticsCaches(userId: string) {
        await this.redis.del(`analytics:action-feed:${userId}`);
    }
}
