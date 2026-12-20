import { Test, TestingModule } from '@nestjs/testing';
import { AnalyticsService } from './analytics.service';
import { PrismaService } from '../../prisma.service';
import { RedisService } from '../../redis.service';
import { BudgetsService } from '../budgets/budgets.service';

describe('AnalyticsService', () => {
  let service: AnalyticsService;
  let prisma: PrismaService;
  let redis: RedisService;

  const mockUserId = 'user-123';

  const mockTransaction = (overrides = {}) => ({
    id: 'tx-1',
    userId: mockUserId,
    amount: 100,
    type: 'expense',
    description: 'Test',
    categoryId: 'food',
    categoryLabel: 'Yemek',
    date: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });

  const mockPrismaService = {
    transaction: {
      findMany: jest.fn(),
    },
    bill: {
      findMany: jest.fn(),
    },
    subscription: {
      findMany: jest.fn(),
    },
    savingsActionOutcome: {
      findMany: jest.fn(),
      upsert: jest.fn(),
    },
  };

  const mockBudgetsService = { getBudgetStatus: jest.fn() };

  const mockRedisService = {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AnalyticsService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: RedisService, useValue: mockRedisService },
        { provide: BudgetsService, useValue: mockBudgetsService },
      ],
    }).compile();

    service = module.get<AnalyticsService>(AnalyticsService);
    prisma = module.get<PrismaService>(PrismaService);
    redis = module.get<RedisService>(RedisService);

    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getMonthlyComparison', () => {
    it('should return cached data if available', async () => {
      const cachedData = [{ month: 'Aralık', year: 2024, income: 1000, expense: 500, balance: 500, transactionCount: 10 }];
      mockRedisService.get.mockResolvedValue(cachedData);

      const result = await service.getMonthlyComparison(mockUserId, 6);

      expect(result).toEqual(cachedData);
      expect(prisma.transaction.findMany).not.toHaveBeenCalled();
    });

    it('should calculate monthly data when not cached', async () => {
      mockRedisService.get.mockResolvedValue(null);
      mockPrismaService.transaction.findMany.mockResolvedValue([
        mockTransaction({ type: 'income', amount: 1000 }),
        mockTransaction({ type: 'expense', amount: 300 }),
      ]);

      const result = await service.getMonthlyComparison(mockUserId, 1);

      expect(result).toHaveLength(1);
      expect(result[0].income).toBe(1000);
      expect(result[0].expense).toBe(300);
      expect(result[0].balance).toBe(700);
      expect(redis.set).toHaveBeenCalled();
    });
  });

  describe('getCategoryTrends', () => {
    it('should return category trends for month period', async () => {
      mockPrismaService.transaction.findMany
        .mockResolvedValueOnce([
          mockTransaction({ categoryId: 'food', amount: 500 }),
          mockTransaction({ categoryId: 'transport', amount: 200 }),
        ])
        .mockResolvedValueOnce([
          mockTransaction({ categoryId: 'food', amount: 400 }),
        ]);

      const result = await service.getCategoryTrends(mockUserId, 'month');

      expect(result).toHaveLength(2);
      expect(result[0].categoryId).toBe('food');
      expect(result[0].currentPeriod).toBe(500);
      expect(result[0].previousPeriod).toBe(400);
    });

    it('should calculate trend direction correctly', async () => {
      mockPrismaService.transaction.findMany
        .mockResolvedValueOnce([
          mockTransaction({ categoryId: 'food', amount: 600 }),
        ])
        .mockResolvedValueOnce([
          mockTransaction({ categoryId: 'food', amount: 400 }),
        ]);

      const result = await service.getCategoryTrends(mockUserId, 'month');

      expect(result[0].trend).toBe('up');
      expect(result[0].changePercent).toBe(50);
    });
  });

  describe('getSpendingForecast', () => {
    it('should return cached forecast if available', async () => {
      const cachedForecast = {
        predictedExpense: 1000,
        predictedIncome: 2000,
        confidence: 75,
        basedOnMonths: 3,
        topCategoryPredictions: [],
      };
      mockRedisService.get.mockResolvedValue(cachedForecast);

      const result = await service.getSpendingForecast(mockUserId);

      expect(result).toEqual(cachedForecast);
      expect(prisma.transaction.findMany).not.toHaveBeenCalled();
    });

    it('should calculate forecast from transaction history', async () => {
      mockRedisService.get.mockResolvedValue(null);

      const now = new Date();
      const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 15);

      mockPrismaService.transaction.findMany.mockResolvedValue([
        mockTransaction({ type: 'income', amount: 3000, date: lastMonth }),
        mockTransaction({ type: 'expense', amount: 1000, date: lastMonth, categoryId: 'food' }),
        mockTransaction({ type: 'expense', amount: 500, date: lastMonth, categoryId: 'transport' }),
      ]);

      const result = await service.getSpendingForecast(mockUserId);

      expect(result.predictedIncome).toBe(3000);
      expect(result.predictedExpense).toBe(1500);
      expect(result.topCategoryPredictions).toHaveLength(2);
      expect(redis.set).toHaveBeenCalled();
    });
  });

  describe('getDailySpending', () => {
    it('should return daily spending data', async () => {
      const today = new Date();
      const todayStr = today.toISOString().split('T')[0];

      mockPrismaService.transaction.findMany.mockResolvedValue([
        mockTransaction({ amount: 50, date: today }),
        mockTransaction({ amount: 75, date: today }),
      ]);

      const result = await service.getDailySpending(mockUserId);

      expect(result).toHaveLength(1);
      expect(result[0].date).toBe(todayStr);
      expect(result[0].amount).toBe(125);
    });

    it('should handle empty transactions', async () => {
      mockPrismaService.transaction.findMany.mockResolvedValue([]);

      const result = await service.getDailySpending(mockUserId);

      expect(result).toEqual([]);
    });
  });

  describe('getSavingsRate', () => {
    it('should calculate savings rate correctly', async () => {
      mockPrismaService.transaction.findMany.mockResolvedValue([
        mockTransaction({ type: 'income', amount: 5000 }),
        mockTransaction({ type: 'expense', amount: 3000 }),
      ]);

      const result = await service.getSavingsRate(mockUserId);

      expect(result.saved).toBe(2000);
      expect(result.rate).toBe(40);
      expect(result.target).toBe(1000); // 20% of income
    });

    it('should handle zero income', async () => {
      mockPrismaService.transaction.findMany.mockResolvedValue([
        mockTransaction({ type: 'expense', amount: 500 }),
      ]);

      const result = await service.getSavingsRate(mockUserId);

      expect(result.rate).toBe(0);
      expect(result.saved).toBe(0);
    });

    it('should handle negative savings', async () => {
      mockPrismaService.transaction.findMany.mockResolvedValue([
        mockTransaction({ type: 'income', amount: 1000 }),
        mockTransaction({ type: 'expense', amount: 1500 }),
      ]);

      const result = await service.getSavingsRate(mockUserId);

      expect(result.saved).toBe(0); // Clamped to 0
      expect(result.rate).toBe(0); // Clamped to 0
    });
  });

  describe('getActionFeed', () => {
    it('should return cached action feed if available', async () => {
      const cachedFeed = {
        generatedAt: new Date().toISOString(),
        attentionScore: 25,
        items: [
          {
            id: 'budget:food',
            type: 'budget',
            priority: 'high',
            title: 'Food budget',
            description: 'Budget is over.',
            href: '/dashboard/budgets',
          },
        ],
      };
      mockRedisService.get.mockResolvedValue(cachedFeed);

      const result = await service.getActionFeed(mockUserId);

      expect(result).toEqual(cachedFeed);
      expect(prisma.transaction.findMany).not.toHaveBeenCalled();
    });

    it('should build a prioritized action feed from financial signals', async () => {
      mockRedisService.get.mockResolvedValue(null);
      jest.spyOn(service, 'getSavingsActions').mockResolvedValue([
        {
          id: 'reduce_category_spend:food',
          actionType: 'reduce_category_spend',
          estimatedMonthlySaving: 120,
          confidence: 80,
          reason: 'Food spend is rising.',
        },
      ]);

      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);

      mockPrismaService.transaction.findMany.mockResolvedValue([
        mockTransaction({ type: 'income', amount: 1000, date: new Date() }),
        mockTransaction({ type: 'expense', amount: -700, date: new Date(), categoryId: 'food' }),
      ]);
      mockBudgetsService.getBudgetStatus.mockResolvedValue([
        {
          categoryId: 'food',
          categoryLabel: 'Yemek',
          period: 'monthly',
          spent: 700,
          limitAmount: 500,
          isOverBudget: true,
          isNearLimit: true,
        },
      ]);
      mockPrismaService.bill.findMany.mockResolvedValue([
        {
          id: 'bill-1',
          name: 'Internet',
          amount: 250,
          dueDate: tomorrow,
        },
      ]);
      mockPrismaService.subscription.findMany.mockResolvedValue([
        {
          id: 'sub-1',
          name: 'Netflix',
          amount: 199,
          billingCycle: 'monthly',
          nextBillingDate: tomorrow,
        },
      ]);

      const result = await service.getActionFeed(mockUserId);

      expect(result.items.length).toBeGreaterThan(0);
      expect(result.items[0].priority).toBe('critical');
      expect(result.items.some((item) => item.id === 'budget:food')).toBe(true);
      expect(result.items.some((item) => item.id === 'bill:bill-1')).toBe(true);
      expect(result.attentionScore).toBeGreaterThan(0);
      expect(redis.set).toHaveBeenCalledWith(
        `analytics:action-feed:${mockUserId}`,
        expect.objectContaining({ items: expect.any(Array) }),
        120,
      );
    });

    it('uses fresh period spending for budget actions, including zero-limit budgets', async () => {
      mockRedisService.get.mockResolvedValueOnce({
        generatedAt: new Date(2000, 0, 1).toISOString(),
        attentionScore: 0,
        items: [],
      });
      jest.spyOn(service, 'getSavingsActions').mockResolvedValue([]);
      mockPrismaService.transaction.findMany.mockResolvedValue([
        mockTransaction({ type: 'expense', amount: -950, categoryId: 'weekly' }),
      ]);
      mockPrismaService.bill.findMany.mockResolvedValue([]);
      mockPrismaService.subscription.findMany.mockResolvedValue([]);
      mockBudgetsService.getBudgetStatus.mockResolvedValue([
        { categoryId: 'weekly', period: 'weekly', spent: 100, limitAmount: 500, isOverBudget: false, isNearLimit: false },
        { categoryId: 'yearly', categoryLabel: 'Ulaşım', period: 'yearly', spent: 1200, limitAmount: 1000, isOverBudget: true, isNearLimit: true },
        { categoryId: 'zero', categoryLabel: 'Kahve', period: 'weekly', spent: 25, limitAmount: 0, isOverBudget: true, isNearLimit: true },
        { categoryId: 'idle', period: 'monthly', spent: 0, limitAmount: 0, isOverBudget: false, isNearLimit: true },
      ]);

      const result = await service.getActionFeed(mockUserId);

      expect(mockBudgetsService.getBudgetStatus).toHaveBeenCalledWith(mockUserId, { now: expect.any(Date), fresh: true });
      expect(result.items.filter((item) => item.type === 'budget')).toEqual([
        expect.objectContaining({ id: 'budget:yearly', priority: 'high', description: 'Yıllık kullanım %120.', impactAmount: 200 }),
        expect.objectContaining({ id: 'budget:zero', priority: 'high', description: 'Haftalık sıfır limit ₺25.00 aşıldı.', impactAmount: 25 }),
      ]);
    });
  });
});
