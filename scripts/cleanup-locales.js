const fs = require('fs');

function cleanupLocale(filePath, isArabic = false) {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));

    // Recursive function to remove [ar] prefix and improve translations
    function processObject(obj) {
        for (const key in obj) {
            if (typeof obj[key] === 'object' && obj[key] !== null) {
                processObject(obj[key]);
            } else if (typeof obj[key] === 'string') {
                if (isArabic) {
                    // Remove "[ar] " or "[ar]" prefix
                    obj[key] = obj[key].replace(/^\[ar\]\s*/i, '');

                    // Simple common translations for "auto" keys if they look like English
                    if (key.startsWith('auto') || true) {
                        const val = obj[key].toLowerCase();
                        if (val === 'create') obj[key] = 'إنشاء';
                        if (val === 'save') obj[key] = 'حفظ';
                        if (val === 'cancel') obj[key] = 'إلغاء';
                        if (val === 'delete') obj[key] = 'حذف';
                        if (val === 'edit') obj[key] = 'تعديل';
                        if (val === 'actions') obj[key] = 'إجراءات';
                        if (val === 'status') obj[key] = 'الحالة';
                        if (val === 'name') obj[key] = 'الاسم';
                        if (val === 'code') obj[key] = 'الرمز';
                        if (val === 'total') obj[key] = 'الإجمالي';
                        if (val === 'date') obj[key] = 'التاريخ';
                        if (val === 'search') obj[key] = 'بحث';
                        if (val === 'active') obj[key] = 'نشط';
                        if (val === 'ready') obj[key] = 'جاهز';
                    }
                }
            }
        }
    }

    processObject(data);

    // Add missing critical keys
    if (!data.nav) data.nav = {};
    data.nav['hr'] = isArabic ? "الموارد البشرية والرواتب" : "HR & Payroll";
    data.nav['sales-invoices'] = isArabic ? "فواتير المبيعات" : "Sales Invoices";
    data.nav['material-requisitions'] = isArabic ? "طلبات المواد" : "Material Requisitions";
    data.nav['production-schedule'] = isArabic ? "جدول الإنتاج" : "Production Schedule";
    data.nav['work-orders'] = isArabic ? "أوامر العمل" : "Work Orders";
    data.nav['quality-control'] = isArabic ? "مراقبة الجودة" : "Quality Control";
    data.nav['cost-centers-machines'] = isArabic ? "مراكز التكلفة والآلات" : "Cost Centers & Machines";
    data.nav['quotations'] = isArabic ? "العروض" : "Quotations";
    data.nav['delivery-notes'] = isArabic ? "سيندات التسليم" : "Delivery Notes";
    data.nav['warranty-returns'] = isArabic ? "الضمان والإرجاع" : "Warranty & Returns";
    data.nav['account-defaults'] = isArabic ? "افتراضيات الحساب" : "Account Defaults";
    data.nav['backup-restore'] = isArabic ? "النسخ الاحتياطي والاستعادة" : "Backup & Restore";
    data.nav['bulk-operations'] = isArabic ? "العمليات المجمعة" : "Bulk Operations";
    data.nav['maintenance'] = isArabic ? "الصيانة" : "Maintenance";

    if (!data.role) data.role = {};
    data.role['admin'] = isArabic ? "مسؤول" : "Administrator";
    data.role['manager'] = isArabic ? "مدير" : "Manager";
    data.role['user'] = isArabic ? "مستخدم" : "User";

    if (!data.auto) data.auto = {};
    data.auto['bom_system'] = isArabic ? "نظام BOM" : "BOM System";
    data.auto['administrator'] = isArabic ? "مسؤول" : "Administrator";

    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
    console.log(`Cleaned up ${filePath}`);
}

cleanupLocale('client/src/locales/en.json', false);
cleanupLocale('client/src/locales/ar.json', true);
