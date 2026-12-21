import { Test } from "@nestjs/testing";
import { PrismaService } from "../../prisma.service";
import { BudgetsService } from "../budgets/budgets.service";
import { SmartNotificationService } from "./smart-notification.service";

describe("SmartNotificationService budget alerts", () => {
  let service: SmartNotificationService;
  const getBudgetStatus = jest.fn();

  beforeEach(async () => {
    getBudgetStatus.mockReset();
    const module = await Test.createTestingModule({
      providers: [
        SmartNotificationService,
        { provide: PrismaService, useValue: {} },
        { provide: BudgetsService, useValue: { getBudgetStatus } },
      ],
    }).compile();

    service = module.get(SmartNotificationService);
  });

  it("uses period spending and classifies a fully used limit as a warning", async () => {
    getBudgetStatus.mockResolvedValue([
      { id: "weekly", period: "weekly", spent: 20, limitAmount: 100, remaining: 80, isOverBudget: false },
      { id: "monthly", categoryLabel: "Ev", period: "monthly", spent: 100, limitAmount: 100, remaining: 0, isOverBudget: false },
      { id: "yearly", categoryLabel: "Ulaşım", period: "yearly", spent: 125, limitAmount: 100, remaining: 0, isOverBudget: true },
      { id: "weekly-info", categoryLabel: "Market", period: "weekly", spent: 75, limitAmount: 100, remaining: 25, isOverBudget: false },
    ]);

    const alerts = await service.getBudgetAlerts("user-1");

    expect(getBudgetStatus).toHaveBeenCalledWith("user-1", { now: expect.any(Date), fresh: true });
    expect(alerts).toEqual([
      expect.objectContaining({ id: "budget_warning_monthly", priority: "high", message: expect.stringContaining("aylık bütçenin %100") }),
      expect.objectContaining({
        id: "budget_exceeded_yearly",
        priority: "urgent",
        message: expect.stringContaining("yıllık bütçeyi ₺25.00"),
        data: { budgetId: "yearly", spent: 125, limit: 100 },
        actionUrl: "/budgets",
      }),
      expect.objectContaining({ id: "budget_info_weekly-info", priority: "medium", message: expect.stringContaining("haftalık bütçenin %75") }),
    ]);
  });

  it("shows zero-limit overages in currency and skips idle zero-limit budgets", async () => {
    getBudgetStatus.mockResolvedValue([
      { id: "empty", period: "weekly", spent: 0, limitAmount: 0, isOverBudget: false },
      { id: "spent", categoryLabel: "Kahve", period: "weekly", spent: 35, limitAmount: 0, isOverBudget: true },
    ]);

    const alerts = await service.getBudgetAlerts("user-1");

    expect(alerts).toEqual([
      expect.objectContaining({ id: "budget_exceeded_spent", message: expect.stringContaining("haftalık bütçeyi ₺35.00") }),
    ]);
  });
});
