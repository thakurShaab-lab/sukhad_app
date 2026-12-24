const { eq, and, asc } = require('drizzle-orm')
const db = require('../config/drizzle')
const { tblAdmin } = require('../schema/tbl-admin')

// active super admin (admin_type 1)
const activeSuperAdmin = and(
    eq(tblAdmin.adminType, '1'),
    eq(tblAdmin.status, '1')
)

// admin_cent (percentage) of the active super admin (admin_type 1)
const getAdminCent = async () => {
    const [admin] = await db
        .select({ adminCent: tblAdmin.adminCent })
        .from(tblAdmin)
        .where(activeSuperAdmin)
        .orderBy(asc(tblAdmin.adminId))
        .limit(1)

    return admin ? admin.adminCent : null
}

// metal margin amounts and signs ("+" / "-") of the active super admin; null when there is no such admin
const getMetalMargins = async () => {
    const [admin] = await db
        .select({
            ptMarginAmount: tblAdmin.ptMarginAmount,
            pdMarginAmount: tblAdmin.pdMarginAmount,
            rhMarginAmount: tblAdmin.rhMarginAmount,
            pt: tblAdmin.pt,
            pd: tblAdmin.pd,
            rh: tblAdmin.rh,
        })
        .from(tblAdmin)
        .where(activeSuperAdmin)
        .orderBy(asc(tblAdmin.adminId))
        .limit(1)

    return admin || null
}

module.exports = { getAdminCent, getMetalMargins }
