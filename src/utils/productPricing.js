/**
 * Function 2: Product Price Calculator.
 *
 * Independent of the metal price calculator API (/metal_stats_pages/metal-price-calculator):
 * it never reads wl_metal_calculator, so calculator changes do not affect product prices.
 *
 * For each product (wl_products):
 *   prod_weight = total weight in KG, prod_pt / prod_pd / prod_ph = Pt / Pd / Rh in PPM
 *
 *   Same steps as UPDATED SUKHAD ENTERPRISES.xlsx:
 *   B6  Metal Troy Ounces (100%) = weight (KG) x PPM x 0.001 / 31.1035   (=$A4*B4*0.001/31.1035)
 *   B10 Payable Troy Ounces      = B6 x admin_cent % (tbl_admin)          (=B6*B8%)
 *   B11 Truncated Troy Ounces    = TRUNC(B10, 3)                          (=TRUNC(B10,3))
 *   B16 Metal Value              = B11 x live market price per troy ounce (USD +/- tbl_admin margin, converted to INR)
 *   B18 productPrice             = Platinum Value + Palladium Value + Rhodium Value
 *   originalPrice                = B6 x live market price per troy ounce, summed (100%, not truncated)
 *   Metal Quantity (g)           = weight (g) x PPM / 1,000,000            (Function 1, shown in priceDetails)
 */
const { getLatestMetalPrices, getExchangeRate } = require('./metalData')
const { getMetalMargins, adjustPrice } = require('./metalMargin')
const { calculatePreciousMetalContent, toSafeNumber } = require('./preciousMetal')
const adminModel = require('../models/admin.model')
const { currencyFields } = require('./currencySymbol')

// const CURRENCY = 'INR'
const CURRENCY = 'INR'
const GRAMS_PER_TROY_OZ = 31.1034768
const GRAMS_PER_KG = 1000
const SYMBOLS = { platinum: 'XPT', palladium: 'XPD', rhodium: 'XRH' }
const METALS = Object.keys(SYMBOLS)

// Excel (UPDATED SUKHAD ENTERPRISES.xlsx): =$A4*B4*0.001/31.1035  (A4 = weight KG, B4 = PPM)
const EXCEL_GRAMS_FACTOR = 0.001
const EXCEL_GRAMS_PER_TROY_OZ = 31.1035

const round2 = (n) => Math.round(n * 100) / 100
const round6 = (n) => Math.round(n * 1000000) / 1000000

// full precision; rounded only for display
const metalTroyOunces = (weightKg, ppm) => (weightKg * ppm * EXCEL_GRAMS_FACTOR) / EXCEL_GRAMS_PER_TROY_OZ

// Excel =B6*B8%
const payableTroyOunces = (troyOunces, percent) => troyOunces * (percent / 100)

// Excel =TRUNC(B10,3) -> Math.trunc(B10 * 1000) / 1000
// (B10 * 1000 is cleaned to 9 decimals first so a float error such as 214.99999999997 stays 215, like Excel)
const truncate3 = (value) => Math.trunc(Number((value * 1000).toFixed(9))) / 1000

// live market prices are quoted in USD per troy ounce; the tbl_admin margin is applied in USD, then converted
const MARKET_CURRENCY = 'USD'

/**
 * Live market price per gram in INR, e.g. { platinum: 4201.55, palladium: 2805.10, rhodium: 26850.40 },
 * plus pricesPerOunce (INR per troy ounce) used for the metal values:
 *   1. live market price per troy ounce in USD
 *   2. +/- the tbl_admin margin of the metal (USD per troy ounce, same logic as the other metal price APIs)
 *   3. converted to INR with the live USD -> INR exchange rate
 * Loaded once per request (rates are cached for 60 seconds). Returns null when rates are unavailable; never throws.
 */
const getMarketPricesPerGram = async () => {
    try {
        const [usdPerOunce, margins, usdToInr] = await Promise.all([
            getLatestMetalPrices(Object.values(SYMBOLS), MARKET_CURRENCY),
            getMetalMargins(),
            getExchangeRate(MARKET_CURRENCY, CURRENCY),
        ])

        const perOunce = Object.fromEntries(
            Object.values(SYMBOLS).map((symbol) => [symbol, adjustPrice(usdPerOunce[symbol], margins[symbol]) * usdToInr])
        )

        return {
            ...Object.fromEntries(
                Object.entries(SYMBOLS).map(([metal, symbol]) => [metal, perOunce[symbol] / GRAMS_PER_TROY_OZ])
            ),
            pricesPerOunce: Object.fromEntries(
                Object.entries(SYMBOLS).map(([metal, symbol]) => [metal, perOunce[symbol]])
            ),
        }
    } catch (error) {
        console.error('Product pricing market rate error:', error.message)
        return null
    }
}

/**
 * Percentage (tbl_admin.admin_cent) of the product value to display, e.g. 50 => 50%.
 * Returns null when it cannot be read; never throws.
 */
const getProductPricePercent = async () => {
    try {
        const value = await adminModel.getAdminCent()
        const percent = Number(value)
        return value === null || value === undefined || !Number.isFinite(percent) || percent < 0
            ? null
            : Math.min(percent, 100)
    } catch (error) {
        console.error('Product price percentage error:', error.message)
        return null
    }
}

/**
 * Function 2: price of one product from its database values.
 * @param product          row with prodWeight, prodPt, prodPd, prodPh (strings from the database)
 * @param pricesPerGram    result of getMarketPricesPerGram() (null when rates are unavailable)
 * @param pricePercent     result of getProductPricePercent() (null when unavailable)
 * @returns { productPrice, originalPrice, priceDetails }
 */
const calculateProductPrice = (product, pricesPerGram, pricePercent) => {
    const content = calculatePreciousMetalContent({
        // prod_weight is stored in KG (same as the calculator weight)
        weight: toSafeNumber(product?.prodWeight) * GRAMS_PER_KG,
        pt: product?.prodPt,
        pd: product?.prodPd,
        rh: product?.prodPh,
    })

    // Excel: =$A4*B4*0.001/31.1035 -> troy ounces per metal (full precision)
    const weightKg = toSafeNumber(product?.prodWeight)
    const troyOunces = Object.fromEntries(
        METALS.map((metal) => [metal, metalTroyOunces(weightKg, content.ppm[metal])])
    )
    troyOunces.total = troyOunces.platinum + troyOunces.palladium + troyOunces.rhodium

    // troy ounces x live market price per troy ounce (same units)
    const hasPrices = Boolean(pricesPerGram)
    const pricePerOunce = (metal) => pricesPerGram.pricesPerOunce[metal]

    // 100% value (B6 x price), shown as originalPrice
    const fullValue = (metal) => hasPrices ? troyOunces[metal] * pricePerOunce(metal) : null
    const originalPrice = hasPrices
        ? round2(fullValue('platinum') + fullValue('palladium') + fullValue('rhodium'))
        : null

    // Excel B10 / B11 / B16: payable ounces (admin_cent %), truncated to 3 decimals, x price per ounce
    // (not shown when the market price or the percentage is unavailable)
    const canPrice = hasPrices && pricePercent !== null
    const metalValue = (metal) => canPrice
        ? truncate3(payableTroyOunces(troyOunces[metal], pricePercent)) * pricePerOunce(metal)
        : null
    const values = Object.fromEntries(METALS.map((metal) => [metal, metalValue(metal)]))

    // Excel B18: sum of the metal values
    const productPrice = canPrice
        ? round2(values.platinum + values.palladium + values.rhodium)
        : null
    const shown = (amount) => amount === null ? null : round2(amount)

    const pricePerGram = (metal) => hasPrices ? round2(pricesPerGram[metal]) : null

    return {
        productPrice,
        originalPrice,
        ...currencyFields(CURRENCY),
        priceDetails: {
            ...currencyFields(CURRENCY),
            weightGrams: content.weightGrams,
            platinumPpm: content.ppm.platinum,
            palladiumPpm: content.ppm.palladium,
            rhodiumPpm: content.ppm.rhodium,
            platinumGrams: content.grams.platinum,
            palladiumGrams: content.grams.palladium,
            rhodiumGrams: content.grams.rhodium,
            totalMetalGrams: content.grams.total,
            platinumTroyOunces: round6(troyOunces.platinum),
            palladiumTroyOunces: round6(troyOunces.palladium),
            rhodiumTroyOunces: round6(troyOunces.rhodium),
            totalTroyOunces: round6(troyOunces.total),
            platinumPricePerGram: pricePerGram('platinum'),
            palladiumPricePerGram: pricePerGram('palladium'),
            rhodiumPricePerGram: pricePerGram('rhodium'),
            platinum: shown(values.platinum),
            palladium: shown(values.palladium),
            rhodium: shown(values.rhodium),
            grandTotal: productPrice,
        },
    }
}

module.exports = {
    getMarketPricesPerGram,
    getProductPricePercent,
    calculateProductPrice,
}
