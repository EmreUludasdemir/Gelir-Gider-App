const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { PrismaClient } = require('@prisma/client');
const { BillsService } = require('../../dist/modules/bills/bills.service');

test('concurrent payment requests commit one recurring bill and preserve the payment date', async () => {
    const testDatabaseUrl = process.env.BILL_TEST_DATABASE_URL;
    assert.ok(testDatabaseUrl, 'Set BILL_TEST_DATABASE_URL to an isolated, migrated test database');
    const prisma = new PrismaClient({ datasourceUrl: testDatabaseUrl });
    const service = new BillsService(prisma, { del: async () => {} });
    let userId;

    try {
        const user = await prisma.user.create({
            data: { email: `bill-test-${randomUUID()}@example.invalid`, password: 'test-account' },
        });
        userId = user.id;
        const bill = await prisma.bill.create({
            data: {
                userId,
                name: 'Electricity',
                amount: 250,
                categoryId: 'utilities',
                categoryLabel: 'Utilities',
                frequency: 'monthly',
                dueDate: new Date('2026-01-31T12:00:00Z'),
            },
        });

        const [first, second] = await Promise.all([
            service.markAsPaid(userId, bill.id),
            service.markAsPaid(userId, bill.id),
        ]);
        assert.equal(first.isPaid, true);
        assert.ok(first.paidAt);
        assert.deepEqual(second.paidAt, first.paidAt);
        assert.deepEqual((await service.markAsPaid(userId, bill.id)).paidAt, first.paidAt);

        const successors = await prisma.bill.findMany({ where: { userId, id: { not: bill.id } } });
        assert.equal(successors.length, 1);
        assert.equal(successors[0].isPaid, false);
        assert.equal(successors[0].dueDate.toISOString(), '2026-02-28T12:00:00.000Z');

        await service.markAsPaid(userId, successors[0].id);
        const next = await prisma.bill.findMany({ where: { userId, isPaid: false } });
        assert.equal(next.length, 1);
        assert.equal(next[0].dueDate.toISOString(), '2026-03-31T12:00:00.000Z');
    } finally {
        try {
            if (userId) await prisma.user.delete({ where: { id: userId } });
        } finally {
            await prisma.$disconnect();
        }
    }
});

test('concurrent bill creation retries share one record and reject a changed payload', async () => {
    const testDatabaseUrl = process.env.BILL_TEST_DATABASE_URL;
    assert.ok(testDatabaseUrl, 'Set BILL_TEST_DATABASE_URL to an isolated, migrated test database');
    const prisma = new PrismaClient({ datasourceUrl: testDatabaseUrl });
    const service = new BillsService(prisma, { del: async () => {} });
    let userId;

    try {
        const user = await prisma.user.create({
            data: { email: `bill-create-test-${randomUUID()}@example.invalid`, password: 'test-account' },
        });
        userId = user.id;
        const dto = {
            name: 'Electricity', amount: 250, dueDate: '2027-01-31',
            categoryId: 'utilities', categoryLabel: 'Utilities',
        };
        const key = randomUUID();
        const [first, second] = await Promise.all([
            service.create(userId, dto, key),
            service.create(userId, dto, key),
        ]);
        assert.equal(first.id, second.id);
        await assert.rejects(service.create(userId, { ...dto, amount: 260 }, key), { status: 409 });
        assert.equal(await prisma.bill.count({ where: { userId } }), 1);

        const deliberateDuplicate = await service.create(userId, dto, randomUUID());
        assert.notEqual(deliberateDuplicate.id, first.id);
        await service.remove(userId, first.id);
        await assert.rejects(service.create(userId, dto, key), { status: 409 });
        assert.equal(await prisma.bill.count({ where: { userId } }), 1);
    } finally {
        try {
            if (userId) await prisma.user.delete({ where: { id: userId } });
        } finally {
            await prisma.$disconnect();
        }
    }
});
