export const DATE_KEY_PATTERNS = [
  /expiry/i,
  /expiration/i,
  /expires/i,
  /renewal/i,
  /renew/i,
  /end.?date/i,
  /due.?date/i,
  /due/i,
  /deadline/i,
  /valid.?until/i,
  /valid.?to/i,
  /expires/i,
  /trial.?end/i,
  /promo.?end/i,
];

export function isDateKey(key: string): boolean {
  return DATE_KEY_PATTERNS.some((pattern) => pattern.test(key));
}

export function parseDateValue(value: string): Date | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  let date = new Date(trimmed);
  if (!isNaN(date.getTime())) return date;

  const dmy = trimmed.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    date = new Date(`${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`);
    if (!isNaN(date.getTime())) return date;
  }

  const mdy = trimmed.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (mdy) {
    date = new Date(`${mdy[3]}-${mdy[1].padStart(2, "0")}-${mdy[2].padStart(2, "0")}`);
    if (!isNaN(date.getTime())) return date;
  }

  return null;
}

export interface DateAlert {
  entityId: string;
  entityName: string;
  entityType: string;
  entityColor: string;
  key: string;
  value: string;
  date: Date;
  daysUntil: number;
  status: "expired" | "urgent" | "warning" | "future";
}

export async function scanDateAlerts(): Promise<DateAlert[]> {
  const entities = await window.entityAPI.list();
  const alerts: DateAlert[] = [];
  const now = new Date();
  now.setHours(0, 0, 0, 0);

  for (const entity of entities as any[]) {
    const rows = await window.entityRowAPI.list(entity.id);
    for (const row of rows as any[]) {
      if (isDateKey(row.row_key)) {
        const date = parseDateValue(row.row_value);
        if (date) {
          const dateOnly = new Date(date);
          dateOnly.setHours(0, 0, 0, 0);
          const msPerDay = 1000 * 60 * 60 * 24;
          const daysUntil = Math.ceil((dateOnly.getTime() - now.getTime()) / msPerDay);

          let status: DateAlert["status"] = "future";
          if (daysUntil < 0) status = "expired";
          else if (daysUntil <= 7) status = "urgent";
          else if (daysUntil <= 30) status = "warning";

          alerts.push({
            entityId: entity.id,
            entityName: entity.name,
            entityType: entity.type,
            entityColor: entity.color || "#64748b",
            key: row.row_key,
            value: row.row_value,
            date,
            daysUntil,
            status,
          });
        }
      }
    }
  }

  return alerts.sort((a, b) => a.daysUntil - b.daysUntil);
}
