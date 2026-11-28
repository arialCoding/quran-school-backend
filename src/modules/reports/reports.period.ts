const pad = (value: number) => String(value).padStart(2, "0");

export interface MonthPeriod {
  year: number;
  month: number;
  from: string;
  to: string;
}

export interface YearPeriod {
  year: number;
  from: string;
  to: string;
}

export function monthPeriod(year: number, month: number): { from: string; to: string } {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    from: `${year}-${pad(month)}-01`,
    to: `${year}-${pad(month)}-${pad(lastDay)}`,
  };
}

export function resolveMonthPeriod(query: { month?: number; year?: number }): MonthPeriod {
  const now = new Date();
  const year = query.year ?? now.getFullYear();
  const month = query.month ?? now.getMonth() + 1;
  return { year, month, ...monthPeriod(year, month) };
}

export function currentMonthPeriod(): MonthPeriod {
  return resolveMonthPeriod({});
}

export function yearPeriod(year: number): YearPeriod {
  return { year, from: `${year}-01-01`, to: `${year}-12-31` };
}
