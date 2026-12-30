import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { BillsService } from './bills.service';
import { PrismaService } from '../../prisma.service';
import { RedisService } from '../../redis.service';

describe('BillsService', () => {
  let service: BillsService;
  let prisma: PrismaService;
  let redis: ReturnType<typeof createMockRedisService>;

  const mockUserId = 'user-123';
  const mockBillId = 'bill-123';

  const mockBill = {
    id: mockBillId,
    userId: mockUserId,
    name: 'Elektrik Faturası',
    amount: 250,
    currency: 'TRY',
    dueDate: new Date('2024-01-15'),
    recurrenceDay: null,
    frequency: 'monthly',
    categoryId: 'utilities',
    categoryLabel: 'Faturalar',
    reminderDays: 3,
    notes: null,
    isPaid: false,
    paidAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const transactionBill = {
    updateMany: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
  };

  const mockPrismaService = {
    $transaction: jest.fn(),
    bill: {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      aggregate: jest.fn(),
    },
  };

  const createMockRedisService = () => ({
    del: jest.fn().mockResolvedValue(undefined),
  });

  beforeEach(async () => {
    redis = createMockRedisService();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BillsService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: RedisService, useValue: redis },
      ],
    }).compile();

    service = module.get<BillsService>(BillsService);
    prisma = module.get<PrismaService>(PrismaService);

    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('should create a new bill', async () => {
      const dto = {
        name: 'Elektrik Faturası',
        amount: 250,
        dueDate: '2024-01-15',
        categoryId: 'utilities',
        categoryLabel: 'Faturalar',
      };

      mockPrismaService.bill.create.mockResolvedValue(mockBill);

      const result = await service.create(mockUserId, dto);

      expect(result).toEqual(mockBill);
      expect(prisma.bill.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: mockUserId,
          name: dto.name,
          amount: dto.amount,
        }),
      });
      expect(redis.del).toHaveBeenCalledWith(`analytics:action-feed:${mockUserId}`);
    });
  });

  describe('findAll', () => {
    it('should return paginated bills', async () => {
      const bills = [mockBill];
      mockPrismaService.bill.findMany.mockResolvedValue(bills);
      mockPrismaService.bill.count.mockResolvedValue(1);

      const result = await service.findAll(mockUserId);

      expect(result.data).toEqual(bills);
      expect(result.meta.total).toBe(1);
      expect(result.meta.page).toBe(1);
    });

    it('should filter by isPaid status', async () => {
      mockPrismaService.bill.findMany.mockResolvedValue([]);
      mockPrismaService.bill.count.mockResolvedValue(0);

      await service.findAll(mockUserId, { isPaid: false });

      expect(prisma.bill.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: mockUserId, isPaid: false },
        }),
      );
    });
  });

  describe('findOne', () => {
    it('should return a bill by id', async () => {
      mockPrismaService.bill.findFirst.mockResolvedValue(mockBill);

      const result = await service.findOne(mockUserId, mockBillId);

      expect(result).toEqual(mockBill);
    });

    it('should throw NotFoundException if bill not found', async () => {
      mockPrismaService.bill.findFirst.mockResolvedValue(null);

      await expect(service.findOne(mockUserId, 'invalid-id')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('should update a bill', async () => {
      const updateDto = { amount: 300 };
      const updatedBill = { ...mockBill, amount: 300 };

      mockPrismaService.bill.findFirst.mockResolvedValue(mockBill);
      mockPrismaService.bill.update.mockResolvedValue(updatedBill);

      const result = await service.update(mockUserId, mockBillId, updateDto);

      expect(result.amount).toBe(300);
      expect(redis.del).toHaveBeenCalledWith(`analytics:action-feed:${mockUserId}`);
    });

    it('resets the preferred day after an explicit due date change', async () => {
      const anchoredBill = { ...mockBill, dueDate: new Date('2026-02-28'), recurrenceDay: 31 };
      mockPrismaService.bill.findFirst.mockResolvedValue(anchoredBill);
      mockPrismaService.bill.update.mockResolvedValue(anchoredBill);

      await service.update(mockUserId, mockBillId, { dueDate: '2026-02-26' });

      expect(prisma.bill.update).toHaveBeenCalledWith({
        where: { id: mockBillId },
        data: { dueDate: new Date('2026-02-26'), recurrenceDay: null },
      });
    });

    it('preserves the preferred day when the due date and frequency are unchanged', async () => {
      const anchoredBill = { ...mockBill, dueDate: new Date('2026-02-28'), recurrenceDay: 31 };
      mockPrismaService.bill.findFirst.mockResolvedValue(anchoredBill);
      mockPrismaService.bill.update.mockResolvedValue(anchoredBill);

      await service.update(mockUserId, mockBillId, { dueDate: '2026-02-28', frequency: 'monthly' });

      expect(prisma.bill.update).toHaveBeenCalledWith({
        where: { id: mockBillId },
        data: { dueDate: new Date('2026-02-28'), frequency: 'monthly' },
      });
    });
  });

  describe('remove', () => {
    it('should delete a bill', async () => {
      mockPrismaService.bill.findFirst.mockResolvedValue(mockBill);
      mockPrismaService.bill.delete.mockResolvedValue(mockBill);

      const result = await service.remove(mockUserId, mockBillId);

      expect(result).toEqual(mockBill);
      expect(prisma.bill.delete).toHaveBeenCalledWith({
        where: { id: mockBillId },
      });
      expect(redis.del).toHaveBeenCalledWith(`analytics:action-feed:${mockUserId}`);
    });
  });

  describe('getUpcoming', () => {
    it('should return upcoming unpaid bills', async () => {
      const upcomingBills = [mockBill];
      mockPrismaService.bill.findMany.mockResolvedValue(upcomingBills);

      const result = await service.getUpcoming(mockUserId, 7);

      expect(result).toEqual(upcomingBills);
      expect(prisma.bill.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            userId: mockUserId,
            isPaid: false,
          }),
        }),
      );
    });
  });

  describe('markAsPaid', () => {
    const paidAt = new Date('2024-01-15T12:00:00Z');
    const paidBill = { ...mockBill, isPaid: true, paidAt };

    beforeEach(() => {
      mockPrismaService.$transaction.mockImplementation((run) => run({ bill: transactionBill }));
      transactionBill.updateMany.mockResolvedValue({ count: 1 });
      transactionBill.findFirst.mockResolvedValue(paidBill);
      transactionBill.create.mockResolvedValue({ id: 'next-bill' });
    });

    it('marks a one-time bill as paid using a conditional, owner-scoped update', async () => {
      const once = { ...paidBill, frequency: 'once' };
      transactionBill.findFirst.mockResolvedValue(once);

      await expect(service.markAsPaid(mockUserId, mockBillId)).resolves.toEqual(once);

      expect(transactionBill.updateMany).toHaveBeenCalledWith({
        where: { id: mockBillId, userId: mockUserId, isPaid: false },
        data: { isPaid: true, paidAt: expect.any(Date) },
      });
      expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
        isolationLevel: 'ReadCommitted',
      });
      expect(transactionBill.create).not.toHaveBeenCalled();
      expect(redis.del).toHaveBeenCalledWith(`analytics:action-feed:${mockUserId}`);
    });

    it('creates only one successor when a second request finds the already-paid bill', async () => {
      transactionBill.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
      const results = await Promise.all([
        service.markAsPaid(mockUserId, mockBillId),
        service.markAsPaid(mockUserId, mockBillId),
      ]);

      expect(results).toEqual([paidBill, paidBill]);
      expect(transactionBill.create).toHaveBeenCalledTimes(1);
      expect(transactionBill.create).toHaveBeenCalledWith({ data: expect.objectContaining({
        userId: mockUserId, frequency: 'monthly', isPaid: false,
      }) });
      expect(prisma.bill.create).not.toHaveBeenCalled();
      expect(prisma.bill.update).not.toHaveBeenCalled();
    });

    it.each([
      ['monthly', '2026-01-31T23:45:00Z', null, '2026-02-28T23:45:00Z', 31],
      ['monthly', '2028-01-31T23:45:00Z', null, '2028-02-29T23:45:00Z', 31],
      ['monthly', '2026-02-28T23:45:00Z', 30, '2026-03-30T23:45:00Z', 30],
      ['monthly', '2026-12-31T23:45:00Z', null, '2027-01-31T23:45:00Z', 31],
      ['yearly', '2028-02-29T23:45:00Z', null, '2029-02-28T23:45:00Z', 29],
      ['yearly', '2031-02-28T23:45:00Z', 29, '2032-02-29T23:45:00Z', 29],
      ['weekly', '2026-03-05T23:45:00Z', null, '2026-03-12T23:45:00Z', null],
    ])('schedules a %s bill due %s (preferred day %s)', async (frequency, due, anchor, next, nextAnchor) => {
      transactionBill.findFirst.mockResolvedValue({
        ...paidBill, frequency, dueDate: new Date(due), recurrenceDay: anchor,
      });

      await service.markAsPaid(mockUserId, mockBillId);

      expect(transactionBill.create).toHaveBeenCalledWith({ data: expect.objectContaining({
        dueDate: new Date(next), recurrenceDay: nextAnchor,
      }) });
    });

    it('rejects a missing or inaccessible record with no successor or cache changes', async () => {
      transactionBill.updateMany.mockResolvedValue({ count: 0 });
      transactionBill.findFirst.mockResolvedValue(null);

      await expect(service.markAsPaid(mockUserId, mockBillId)).rejects.toBeInstanceOf(NotFoundException);
      expect(transactionBill.findFirst).toHaveBeenCalledWith({ where: { id: mockBillId, userId: mockUserId } });
      expect(transactionBill.create).not.toHaveBeenCalled();
      expect(redis.del).not.toHaveBeenCalled();
    });

    it('propagates a successor write failure without invalidating the cache', async () => {
      transactionBill.create.mockRejectedValue(new Error('Could not create successor'));

      await expect(service.markAsPaid(mockUserId, mockBillId)).rejects.toThrow('Could not create successor');
      expect(redis.del).not.toHaveBeenCalled();
    });
  });

  describe('getStatistics', () => {
    it('should return bill statistics', async () => {
      mockPrismaService.bill.count
        .mockResolvedValueOnce(5) // totalBills
        .mockResolvedValueOnce(2); // unpaidBills
      mockPrismaService.bill.aggregate
        .mockResolvedValueOnce({ _sum: { amount: 1000 } }) // totalAmount
        .mockResolvedValueOnce({ _sum: { amount: 400 } }); // upcomingAmount

      const result = await service.getStatistics(mockUserId);

      expect(result).toEqual({
        totalBills: 5,
        unpaidBills: 2,
        totalAmount: 1000,
        upcomingAmount: 400,
      });
    });

    it('should handle null amounts', async () => {
      mockPrismaService.bill.count
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(0);
      mockPrismaService.bill.aggregate
        .mockResolvedValueOnce({ _sum: { amount: null } })
        .mockResolvedValueOnce({ _sum: { amount: null } });

      const result = await service.getStatistics(mockUserId);

      expect(result.totalAmount).toBe(0);
      expect(result.upcomingAmount).toBe(0);
    });
  });
});
