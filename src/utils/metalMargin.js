const adminModel = require('../models/admin.model')

/**
 * Metal margin adjustment (tbl_admin of the active super admin):
 *   pt_margin_amount + pt ("+" / "-")  -> Platinum  (XPT)
 *   pd_margin_amount + pd ("+" / "-")  -> Palladium (XPD)
 *   rh_margin_amount + rh ("+" / "-")  -> Rhodium   (XRH)
 *
 * "-" subtracts the margin amount from the live market price, "+" adds it.
 * The margin amount is in the same currency and unit as the price it is applied to.
 * Used by /home-pages/home, /metal_stats_pages/metals-stats, /metal_stats_pages/metal-specifications
 * and /metal_stats_pages/metal-price-calculator (live market prices only, per troy ounce before the kg conversion).
 */

const MARGIN_COLUMNS = {
    XPT: { amount: 'ptMarginAmount', sign: 'pt' },
    XPD: { amount: 'pdMarginAmount', sign: 'pd' },
    XRH: { amount: 'rhMarginAmount', sign: 'rh' },
}

const DEFAULT_SIGN = '-'

const round2 = (n) => Math.round(n * 100) / 100

const toAmount = (value) => {
    const amount = Number(value)
    return Number.isFinite(amount) && amount > 0 ? amount : 0
}

// { XPT: { marginType: '-', marginAmount: 10 }, ... }; margin 0 when no active super admin exists
const getMetalMargins = async () => {
    const admin = await adminModel.getMetalMargins()

    return Object.fromEntries(
        Object.entries(MARGIN_COLUMNS).map(([symbol, column]) => [
            symbol,
            {
                marginType: admin?.[column.sign] === '+' ? '+' : DEFAULT_SIGN,
                marginAmount: toAmount(admin?.[column.amount]),
            },
        ])
    )
}

// live price +/- margin at full precision (no rounding), never below 0
const adjustPrice = (price, margin) => {
    const livePrice = Number(price)
    if (!Number.isFinite(livePrice) || !margin) return price

    const adjusted = margin.marginType === '+'
        ? livePrice + margin.marginAmount
        : livePrice - margin.marginAmount

    return Math.max(adjusted, 0)
}

// live price +/- margin, rounded like the existing prices (2 decimals), never below 0
const applyMargin = (price, margin) => {
    if (!margin || !Number.isFinite(Number(price))) return price
    return round2(adjustPrice(price, margin))
}

/**
 * Applies the margins to the getMetalRates() result: `price` becomes the adjusted price.
 * No keys are added or removed; all other keys are unchanged.
 */
const applyMarginsToRates = async (rates) => {
    if (!rates || !Array.isArray(rates.metals)) return rates

    const margins = await getMetalMargins()

    return {
        ...rates,
        metals: rates.metals.map((metal) => {
            const margin = margins[metal.symbol]
            if (!margin) return metal

            return {
                ...metal,
                price: applyMargin(metal.price, margin),
            }
        }),
    }
}

module.exports = { getMetalMargins, adjustPrice, applyMargin, applyMarginsToRates }
