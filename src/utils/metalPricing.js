/**
 * Metal price calculator (/metal_stats_pages/metal-price-calculator) - calculation logic only.
 * Not used by product pricing (see productPricing.js).
 *
 * Same calculation as the "UPDATED SUKHAD ENTERPRISES" workbook, in troy ounces:
 *
 * Per metal (Pt, Pd, Rh):
 *   1. Ounces at 100%  (B6)  = scrap weight KG x PPM x 0.001 / 31.1035            (=$A4*B4*0.001/31.1035)
 *   2. Returned ounces (B10) = B6 x return rate / 100                              (=B6*B8%)
 *   3. Minimum deduction     = applied after the return rate (not in the workbook; 0 = workbook):
 *                              max(min(B10, B6 - weight KG x deduction PPM x 0.001 / 31.1035), 0)
 *   4. Payable ounces  (B11) = TRUNC(step 3, 3)                                    (=TRUNC(B10,3))
 *   5. Metal value     (B16) = B11 x price per troy ounce                         (=B12*B11)
 *   6. Refining              = payable KG (B11 in KG) x refining charge per KG (not in the workbook)
 * Totals:
 *   7. Gross metal value (B18) = Pt value + Pd value + Rh value                     (=B16+C16+D16)
 *   8. Treatment fee           = scrap weight KG x treatment fee (charged once; not in the workbook)
 *   9. Lease charge      (B20) = B18 x interest rate % x days out / 365              (=B18*B19*120/365)
 *  10. Final scrap value (B21) = B18 - refining charges - treatment fee - lease      (=B18-B20)
 *
 * Prices come in per KG (market / saved settings) and are converted back to per troy ounce for step 5.
 */

// metal price calculator currency (product prices in productPricing.js stay in INR)
const CURRENCY = 'USD'
const PPM_DIVISOR = 1000000
const GRAMS_PER_KG = 1000
const KG_PER_LB = 0.45359237
const GRAMS_PER_TROY_OZ = 31.1034768
const TROY_OZ_PER_KG = GRAMS_PER_KG / GRAMS_PER_TROY_OZ
const DAYS_PER_YEAR = 365

// workbook constants: =$A4*B4*0.001/31.1035
const EXCEL_GRAMS_FACTOR = 0.001
const EXCEL_GRAMS_PER_TROY_OZ = 31.1035

// defaults shown in the calculator settings screen
const DEFAULT_RETURN_RATE = 85
const DEFAULT_DAYS_OUT = 120

const VALUATION_STATUS = {
    CALCULATED: 'calculated',
    PENDING: 'pending_scrap_details',
}

// decimal-safe rounding (avoids 1.005 -> 1.00 style floating-point errors); only applied to outputs
const roundTo = (n, places) => {
    if (!Number.isFinite(n)) return 0
    const factor = 10 ** places
    // the relative epsilon nudge fixes binary representation errors such as 1.005 * 100 = 100.49999999999999
    const rounded = Math.round(Math.abs(n) * factor * (1 + Number.EPSILON)) / factor
    return (n < 0 ? -rounded : rounded) || 0
}
const round2 = (n) => roundTo(n, 2)
const round4 = (n) => roundTo(n, 4)
const round8 = (n) => roundTo(n, 8)

// price per troy ounce -> price per KG (and back)
const ouncePriceToKg = (pricePerOunce) => pricePerOunce * TROY_OZ_PER_KG
const kgPriceToOunce = (pricePerKg) => pricePerKg / TROY_OZ_PER_KG

// workbook troy ounces (B6) for a weight in KG and a PPM
const troyOunces = (weightKg, ppm) => (weightKg * ppm * EXCEL_GRAMS_FACTOR) / EXCEL_GRAMS_PER_TROY_OZ
// workbook troy ounces -> KG (inverse of troyOunces)
const ouncesToKg = (ounces) => (ounces * EXCEL_GRAMS_PER_TROY_OZ) / GRAMS_PER_KG

// =TRUNC(value, 3); value * 1000 is cleaned to 9 decimals first so a float error such as
// 214.99999999997 stays 215 (as in Excel)
const truncate3 = (value) => Math.trunc(Number((value * 1000).toFixed(9))) / 1000

/**
 * @param weight, weightUnit ('kg' | 'lb'), treatmentFee (per KG of scrap), daysOut, interestRate (% per year)
 * @param metals [{ symbol, name, ppm, pricePerKg, priceSource, returnRate, minimumDeduction (PPM), refiningChargePerKg }]
 *               in the order platinum, palladium, rhodium
 */
const calculateMetalValues = ({
    weight,
    weightUnit = 'kg',
    metals,
    treatmentFee = 0,
    daysOut = DEFAULT_DAYS_OUT,
    interestRate = 0,
}) => {
    const weightKg = weightUnit === 'lb' ? weight * KG_PER_LB : weight
    const hasScrapDetails = weightKg > 0 && metals.some((metal) => metal.ppm > 0)

    const exact = metals.map((metal) => {
        // workbook B6 / B10 / B11 in troy ounces
        const theoreticalOz = troyOunces(weightKg, metal.ppm)
        const returnedOz = (theoreticalOz * metal.returnRate) / 100
        const minimumDeductionOz = troyOunces(weightKg, metal.minimumDeduction)
        const payableOz = truncate3(Math.max(Math.min(returnedOz, theoreticalOz - minimumDeductionOz), 0))

        // workbook B16: payable ounces x price per troy ounce
        const grossValue = payableOz * kgPriceToOunce(metal.pricePerKg)

        // same quantities in KG for the existing response fields and the per-KG refining charge
        const theoreticalKg = ouncesToKg(theoreticalOz)
        const returnedKg = ouncesToKg(returnedOz)
        const minimumDeductionKg = ouncesToKg(minimumDeductionOz)
        const payableKg = ouncesToKg(payableOz)
        const refiningCharge = payableKg * metal.refiningChargePerKg

        return { metal, theoreticalKg, returnedKg, minimumDeductionKg, payableKg, grossValue, refiningCharge }
    })

    const grossValue = exact.reduce((sum, item) => sum + item.grossValue, 0)
    const totalRefiningCharge = exact.reduce((sum, item) => sum + item.refiningCharge, 0)
    const totalTreatmentFee = hasScrapDetails ? weightKg * treatmentFee : 0
    const financeCharge = grossValue * (interestRate / 100) * (daysOut / DAYS_PER_YEAR)
    const totalValue = grossValue - totalRefiningCharge - totalTreatmentFee - financeCharge

    const breakdown = exact.map(({ metal, theoreticalKg, returnedKg, minimumDeductionKg, payableKg, grossValue: value, refiningCharge }) => ({
        symbol: metal.symbol,
        name: metal.name,
        ppm: metal.ppm,
        minimumDeduction: metal.minimumDeduction,
        payablePpm: weightKg > 0 ? round4((payableKg / weightKg) * PPM_DIVISOR) : 0,
        returnRate: metal.returnRate,
        pricePerKg: round2(metal.pricePerKg),
        priceSource: metal.priceSource,
        refiningChargePerKg: metal.refiningChargePerKg,
        metalWeightKg: round8(theoreticalKg),
        metalWeightGrams: round4(theoreticalKg * GRAMS_PER_KG),
        returnedWeightKg: round8(returnedKg),
        minimumDeductionWeightKg: round8(minimumDeductionKg),
        payableWeightKg: round8(payableKg),
        payableWeightGrams: round4(payableKg * GRAMS_PER_KG),
        grossValue: round2(value),
        refiningCharge: round2(refiningCharge),
        value: round2(value - refiningCharge),
    }))

    // individual net price of each metal and their grand total (summed from exact values, rounded once)
    const net = exact.map((item) => item.grossValue - item.refiningCharge)
    const prices = {
        platinum: round2(net[0]),
        palladium: round2(net[1]),
        rhodium: round2(net[2]),
        grandTotal: round2(net[0] + net[1] + net[2]),
    }

    return {
        valuationStatus: hasScrapDetails ? VALUATION_STATUS.CALCULATED : VALUATION_STATUS.PENDING,
        weightKg,
        grossValue,
        totalRefiningCharge,
        totalTreatmentFee,
        financeCharge,
        totalValue,
        prices,
        breakdown,
    }
}

module.exports = {
    CURRENCY,
    DEFAULT_RETURN_RATE,
    DEFAULT_DAYS_OUT,
    VALUATION_STATUS,
    round2,
    round4,
    ouncePriceToKg,
    calculateMetalValues,
}
