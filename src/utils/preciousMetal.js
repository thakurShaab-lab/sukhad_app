/**
 * Function 1: Precious Metal Calculator (pure, standalone).
 *
 * Works only on the values passed in: no product records, no market prices, no database.
 *
 *   Metal Quantity (grams)       = (Weight in grams x Metal PPM) / 1,000,000
 *   Metal Quantity (troy ounces) = Metal grams / 31.1035
 *                                  (same as Excel =$A4*B4*0.001/31.1035 with the weight in KG)
 *
 * Example: 1,000 g with Pt 500 / Pd 300 / Rh 100 PPM
 *   => Pt 0.5 g, Pd 0.3 g, Rh 0.1 g, total 0.9 g
 *   => Pt 0.01608 oz, Pd 0.00965 oz, Rh 0.00322 oz, total 0.02894 oz
 */

const PPM_DIVISOR = 1000000
const GRAMS_PER_TROY_OZ = 31.1035 // as in UPDATED SUKHAD ENTERPRISES.xlsx

const isEmpty = (value) =>
    value === undefined || value === null || String(value).trim() === ''

// string / null / empty / invalid / negative values become 0 (never throws)
const toSafeNumber = (value) => {
    if (isEmpty(value)) return 0
    const number = Number(String(value).trim())
    return Number.isFinite(number) && number >= 0 ? number : 0
}

const round6 = (n) => Math.round(n * 1000000) / 1000000
const round5 = (n) => Math.round(n * 100000) / 100000

const metalGrams = (weightGrams, ppm) => (weightGrams * ppm) / PPM_DIVISOR
const gramsToTroyOunces = (grams) => grams / GRAMS_PER_TROY_OZ

/**
 * @param {{ weight: number|string, pt: number|string, pd: number|string, rh: number|string }} input
 *        weight in grams, pt / pd / rh in PPM
 * @returns quantities in grams (rounded to 6 decimals) and troy ounces (rounded to 5 decimals),
 *          plus the exact values for further calculation
 */
const calculatePreciousMetalContent = ({ weight, pt, pd, rh } = {}) => {
    const weightGrams = toSafeNumber(weight)
    const ppm = {
        platinum: toSafeNumber(pt),
        palladium: toSafeNumber(pd),
        rhodium: toSafeNumber(rh),
    }

    const exact = {
        platinum: metalGrams(weightGrams, ppm.platinum),
        palladium: metalGrams(weightGrams, ppm.palladium),
        rhodium: metalGrams(weightGrams, ppm.rhodium),
    }
    exact.total = exact.platinum + exact.palladium + exact.rhodium

    const exactTroyOunces = {
        platinum: gramsToTroyOunces(exact.platinum),
        palladium: gramsToTroyOunces(exact.palladium),
        rhodium: gramsToTroyOunces(exact.rhodium),
    }
    exactTroyOunces.total = exactTroyOunces.platinum + exactTroyOunces.palladium + exactTroyOunces.rhodium

    return {
        weightGrams,
        ppm: { ...ppm, total: ppm.platinum + ppm.palladium + ppm.rhodium },
        grams: {
            platinum: round6(exact.platinum),
            palladium: round6(exact.palladium),
            rhodium: round6(exact.rhodium),
            total: round6(exact.total),
        },
        exactGrams: exact,
        troyOunces: {
            platinum: round5(exactTroyOunces.platinum),
            palladium: round5(exactTroyOunces.palladium),
            rhodium: round5(exactTroyOunces.rhodium),
            total: round5(exactTroyOunces.total),
        },
        exactTroyOunces,
    }
}

module.exports = {
    toSafeNumber,
    calculatePreciousMetalContent,
}
