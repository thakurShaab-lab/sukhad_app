const { mysqlTable, mysqlEnum, primaryKey, index, unique, int, decimal, char, varchar, text, date, datetime } = require("drizzle-orm/mysql-core");

const wlCronUpdatePrice = mysqlTable("wl_cron_update_price", {
	id: int({ unsigned: true }).autoincrement().notNull(),
	symbol: varchar({ length: 10 }).notNull(),
	metalName: varchar("metal_name", { length: 50 }).default('').notNull(),
	baseCurrency: char("base_currency", { length: 3 }).default('USD').notNull(),
	price: decimal({ precision: 18, scale: 6 }).default('0.000000').notNull(),
	previousPrice: decimal("previous_price", { precision: 18, scale: 6 }),
	// you can use { mode: 'date' }, if you want to have Date as type for this column
	rateDate: date("rate_date", { mode: 'string' }),
	rateTimestamp: int("rate_timestamp", { unsigned: true }),
	apiStatus: mysqlEnum("api_status", ['success','failed']).default('success').notNull(),
	apiMessage: varchar("api_message", { length: 255 }).default('').notNull(),
	apiResponse: text("api_response"),
	lastSuccessAt: datetime("last_success_at", { mode: 'string'}),
	createdAt: datetime("created_at", { mode: 'string'}).notNull(),
	updatedAt: datetime("updated_at", { mode: 'string'}).notNull(),
},
(table) => [
	index("idx_api_status").on(table.apiStatus),
	index("idx_updated_at").on(table.updatedAt),
	primaryKey({ columns: [table.id], name: "wl_cron_update_price_id"}),
	unique("uq_symbol").on(table.symbol),
]);

module.exports = { wlCronUpdatePrice };
