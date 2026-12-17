import { createHash } from "node:crypto";

const TIME_ZONE = "Asia/Dhaka";
const DAY_MS = 24 * 60 * 60 * 1000;
const WINDOWS = {
  day: 30,
  week: 12,
  month: 12,
  year: 5,
};

function dhakaDate(date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function atDhakaMidnight(dateString) {
  return new Date(`${dateString}T00:00:00+06:00`);
}

function shiftDate(dateString, days) {
  const date = new Date(`${dateString}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function monthStart(dateString) {
  return `${dateString.slice(0, 7)}-01`;
}

function shiftMonth(dateString, months) {
  const date = new Date(`${monthStart(dateString)}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 10);
}

function mondayStart(dateString) {
  const day = new Date(`${dateString}T00:00:00Z`).getUTCDay();
  return shiftDate(dateString, -((day + 6) % 7));
}

function periodKey(date, granularity) {
  const dateString = dhakaDate(date);
  if (granularity === "day") return dateString;
  if (granularity === "week") return mondayStart(dateString);
  if (granularity === "month") return dateString.slice(0, 7);
  return dateString.slice(0, 4);
}

export function getAnalyticsWindow(granularity, now = new Date()) {
  if (!Object.hasOwn(WINDOWS, granularity)) {
    throw new TypeError("Unsupported sales analytics granularity.");
  }
  const today = dhakaDate(now);
  let startDate;
  let comparisonStartDate;
  let bucketStarts;

  if (granularity === "day") {
    startDate = shiftDate(today, -(WINDOWS.day - 1));
    comparisonStartDate = shiftDate(startDate, -WINDOWS.day);
    bucketStarts = Array.from({ length: WINDOWS.day }, (_, index) =>
      shiftDate(startDate, index),
    );
  } else if (granularity === "week") {
    const currentWeek = mondayStart(today);
    startDate = shiftDate(currentWeek, -(WINDOWS.week - 1) * 7);
    comparisonStartDate = shiftDate(startDate, -WINDOWS.week * 7);
    bucketStarts = Array.from({ length: WINDOWS.week }, (_, index) =>
      shiftDate(startDate, index * 7),
    );
  } else if (granularity === "month") {
    const currentMonth = monthStart(today);
    startDate = shiftMonth(currentMonth, -(WINDOWS.month - 1));
    comparisonStartDate = shiftMonth(startDate, -WINDOWS.month);
    bucketStarts = Array.from({ length: WINDOWS.month }, (_, index) =>
      shiftMonth(startDate, index),
    );
  } else {
    const currentYear = Number(today.slice(0, 4));
    startDate = `${currentYear - WINDOWS.year + 1}-01-01`;
    comparisonStartDate = `${currentYear - WINDOWS.year * 2 + 1}-01-01`;
    bucketStarts = Array.from({ length: WINDOWS.year }, (_, index) =>
      `${currentYear - WINDOWS.year + 1 + index}-01-01`,
    );
  }

  const currentStart = atDhakaMidnight(startDate);
  const comparisonStart = new Date(
    currentStart.getTime() - (now.getTime() - currentStart.getTime()),
  );
  comparisonStartDate = dhakaDate(comparisonStart);
  const forecastStartDate = shiftDate(today, -89);
  return {
    granularity,
    startDate,
    comparisonStartDate,
    throughDateExclusive: shiftDate(today, 1),
    currentStart,
    comparisonStart,
    end: now,
    forecastStart: atDhakaMidnight(forecastStartDate),
    bucketStarts: bucketStarts.map((start) => ({
      start,
      key: granularity === "month" ? start.slice(0, 7)
        : granularity === "year" ? start.slice(0, 4)
          : granularity === "week" ? start
            : start,
    })),
  };
}

function saleRevenue(order) {
  if (Number.isSafeInteger(order.subtotal)) return order.subtotal;
  return (order.items || []).reduce((total, item) => {
    const lineTotal = Number.isSafeInteger(item.lineTotal)
      ? item.lineTotal
      : Number.isSafeInteger(item.price) && Number.isSafeInteger(item.quantity)
        ? item.price * item.quantity
        : 0;
    return total + lineTotal;
  }, 0);
}

function costSummary(orders) {
  let revenue = 0;
  let costedRevenue = 0;
  let grossProfit = 0;
  let complete = true;

  for (const order of orders) {
    for (const item of order.items || []) {
      const lineRevenue = Number.isSafeInteger(item.lineTotal)
        ? item.lineTotal
        : Number.isSafeInteger(item.price) && Number.isSafeInteger(item.quantity)
          ? item.price * item.quantity
          : 0;
      revenue += lineRevenue;
      if (!Number.isSafeInteger(item.costPrice) || !Number.isSafeInteger(item.quantity)) {
        complete = false;
        continue;
      }
      costedRevenue += lineRevenue;
      grossProfit += lineRevenue - item.costPrice * item.quantity;
    }
  }
  return {
    grossProfit,
    knownGrossProfit: grossProfit,
    costCoveragePercent: revenue ? Math.round((costedRevenue / revenue) * 100) : 100,
    profitComplete: complete,
  };
}

function customerKey(order) {
  if (typeof order.userId === "string" && order.userId) return `user:${order.userId}`;
  const phone = typeof order.customer?.phone === "string"
    ? order.customer.phone.replace(/[\s()+-]/g, "")
    : "";
  if (!phone) return "";
  return `guest:${createHash("sha256").update(phone).digest("hex")}`;
}

function percentageChange(current, previous) {
  if (previous === 0) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}

function baseMetrics(orders, expenses) {
  const revenue = orders.reduce((total, order) => total + saleRevenue(order), 0);
  const profit = costSummary(orders);
  const recordedExpenses = expenses.reduce((total, expense) => total + expense.amount, 0);
  const customers = new Map();
  for (const order of orders) {
    const key = customerKey(order);
    if (!key) continue;
    const customer = customers.get(key) || { orders: 0, spend: 0 };
    customer.orders += 1;
    customer.spend += saleRevenue(order);
    customers.set(key, customer);
  }
  const repeatCustomers = [...customers.values()].filter((customer) => customer.orders > 1).length;
  return {
    revenue,
    orderCount: orders.length,
    averageOrderValue: orders.length ? Math.round(revenue / orders.length) : 0,
    uniqueCustomers: customers.size,
    repeatCustomers,
    repeatCustomerRate: customers.size ? Math.round((repeatCustomers / customers.size) * 1000) / 10 : 0,
    averageCustomerSpend: customers.size ? Math.round(revenue / customers.size) : 0,
    grossProfit: profit.grossProfit,
    knownGrossProfit: profit.knownGrossProfit,
    netProfit: profit.grossProfit - recordedExpenses,
    profitComplete: profit.profitComplete,
    costCoveragePercent: profit.costCoveragePercent,
    recordedExpenses,
  };
}

function buildPerformance(orders) {
  const products = new Map();
  const categories = new Map();
  for (const order of orders) {
    for (const item of order.items || []) {
      if (typeof item.productId !== "string" || !item.productId) continue;
      const quantity = Number.isSafeInteger(item.quantity) ? item.quantity : 0;
      const revenue = Number.isSafeInteger(item.lineTotal)
        ? item.lineTotal
        : Number.isSafeInteger(item.price) ? item.price * quantity : 0;
      const profit = Number.isSafeInteger(item.costPrice)
        ? revenue - item.costPrice * quantity
        : null;
      const categoryName = item.category || "Legacy / not recorded";
      const product = products.get(item.productId) || {
        id: item.productId,
        name: item.name || "Unnamed product",
        category: categoryName,
        quantitySold: 0,
        revenue: 0,
        grossProfit: 0,
        costedRevenue: 0,
        costComplete: true,
      };
      product.quantitySold += quantity;
      product.revenue += revenue;
      if (profit === null) product.costComplete = false;
      else {
        product.grossProfit += profit;
        product.costedRevenue += revenue;
      }
      products.set(item.productId, product);

      const category = categories.get(categoryName) || {
        name: categoryName,
        quantitySold: 0,
        revenue: 0,
        grossProfit: 0,
        costedRevenue: 0,
        costComplete: true,
      };
      category.quantitySold += quantity;
      category.revenue += revenue;
      if (profit === null) category.costComplete = false;
      else {
        category.grossProfit += profit;
        category.costedRevenue += revenue;
      }
      categories.set(categoryName, category);
    }
  }
  const performanceSorter = (left, right) =>
    right.revenue - left.revenue || left.name.localeCompare(right.name);
  return {
    products: [...products.values()]
      .map(({ costComplete, costedRevenue, ...product }) => ({
        ...product,
        costCoveragePercent: product.revenue
          ? Math.round((costedRevenue / product.revenue) * 100)
          : 100,
        profitComplete: costComplete,
      }))
      .sort(performanceSorter)
      .slice(0, 20),
    categories: [...categories.values()]
      .map(({ costComplete, costedRevenue, ...category }) => ({
        ...category,
        costCoveragePercent: category.revenue
          ? Math.round((costedRevenue / category.revenue) * 100)
          : 100,
        profitComplete: costComplete,
      }))
      .sort(performanceSorter),
  };
}

export function buildSalesAnalytics({ orders, expenses, granularity, now = new Date() }) {
  const window = getAnalyticsWindow(granularity, now);
  const currentOrders = orders.filter((order) => {
    const createdAt = order.createdAt instanceof Date ? order.createdAt : new Date(order.createdAt);
    return order.status !== "cancelled" &&
      createdAt >= window.currentStart && createdAt < window.end;
  });
  const previousOrders = orders.filter((order) => {
    const createdAt = order.createdAt instanceof Date ? order.createdAt : new Date(order.createdAt);
    return order.status !== "cancelled" &&
      createdAt >= window.comparisonStart && createdAt < window.currentStart;
  });
  const currentExpenses = expenses.filter((expense) => expense.expenseDate >= window.startDate);
  const previousExpenses = expenses.filter((expense) =>
    expense.expenseDate >= window.comparisonStartDate &&
    expense.expenseDate < window.startDate,
  );
  const metrics = baseMetrics(currentOrders, currentExpenses);
  const previous = baseMetrics(previousOrders, previousExpenses);
  const bucketByKey = new Map(window.bucketStarts.map(({ key, start }) => [key, {
    key,
    start,
    revenue: 0,
    orderCount: 0,
  }]));
  for (const order of currentOrders) {
    const createdAt = order.createdAt instanceof Date ? order.createdAt : new Date(order.createdAt);
    const bucket = bucketByKey.get(periodKey(createdAt, granularity));
    if (!bucket) continue;
    bucket.revenue += saleRevenue(order);
    bucket.orderCount += 1;
  }
  const forecastStart = window.forecastStart;
  const forecastRevenue = orders.reduce((total, order) => {
    const createdAt = order.createdAt instanceof Date ? order.createdAt : new Date(order.createdAt);
    return order.status !== "cancelled" && createdAt >= forecastStart && createdAt < window.end
      ? total + saleRevenue(order)
      : total;
  }, 0);
  const forecastDailyAverage = Math.round(forecastRevenue / 90);
  const performance = buildPerformance(currentOrders);

  return {
    granularity,
    timeZone: TIME_ZONE,
    range: {
      start: window.startDate,
      end: dhakaDate(now),
      comparisonStart: window.comparisonStartDate,
      comparisonEnd: shiftDate(window.startDate, -1),
    },
    metrics,
    comparison: {
      revenue: previous.revenue,
      revenueChangePercent: percentageChange(metrics.revenue, previous.revenue),
      orderCount: previous.orderCount,
      orderChangePercent: percentageChange(metrics.orderCount, previous.orderCount),
      averageOrderValue: previous.averageOrderValue,
      grossProfit: previous.grossProfit,
      netProfit: previous.netProfit,
      recordedExpenses: previous.recordedExpenses,
    },
    buckets: [...bucketByKey.values()],
    performance,
    forecast: {
      method: "90-day daily average",
      daysObserved: 90,
      averageDailyRevenue: forecastDailyAverage,
      projectedRevenue30Days: forecastDailyAverage * 30,
      basisRevenue: forecastRevenue,
    },
    expenses: currentExpenses
      .map((expense) => ({
        id: expense.id,
        expenseDate: expense.expenseDate,
        category: expense.category,
        description: expense.description,
        amount: expense.amount,
      }))
      .sort((left, right) => right.expenseDate.localeCompare(left.expenseDate)),
  };
}
