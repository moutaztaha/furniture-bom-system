const fs = require('fs');
const path = require('path');

function replaceInFile(filePath, replacements) {
    let content = fs.readFileSync(filePath, 'utf8');
    replacements.forEach(({ target, replacement }) => {
        content = content.split(target).join(replacement);
    });
    fs.writeFileSync(filePath, content, 'utf8');
    console.log(`Updated ${filePath}`);
}

// BackupManager.js
replaceInFile('client/src/components/BackupManager.js', [
    {
        target: "text={enabled ? 'Active' : 'Disabled'}",
        replacement: "text={enabled ? t(\"auto.active\", { defaultValue: 'Active' }) : t(\"auto.disabled\", { defaultValue: 'Disabled' })}"
    },
    {
        target: "Restore this ${type} backup?",
        replacement: "{t(\"auto.restore_this_type_backup\", { defaultValue: `Restore this ${type} backup?`, type })}"
    },
    {
        target: "This will replace the current database. Proceed?",
        replacement: "t(\"auto.this_will_replace_the_current_da\", { defaultValue: 'This will replace the current database. Proceed?' })"
    },
    {
        target: "This will overwrite files in uploads.",
        replacement: "t(\"auto.this_will_overwrite_files_in_upl\", { defaultValue: 'This will overwrite files in uploads.' })"
    },
    {
        target: "{provider.configured ? 'Configured' : 'Not Configured'}",
        replacement: "{provider.configured ? t(\"auto.configured\", { defaultValue: 'Configured' }) : t(\"auto.not_configured\", { defaultValue: 'Not Configured' })}"
    },
    {
        target: "text={provider.configured ? 'Ready' : 'Setup Required'}",
        replacement: "text={provider.configured ? t(\"auto.ready\", { defaultValue: 'Ready' }) : t(\"auto.setup_required\", { defaultValue: 'Setup Required' })}"
    },
    {
        target: "title={editingSchedule ? 'Edit Backup Schedule' : 'Create Backup Schedule'}",
        replacement: "title={editingSchedule ? t(\"auto.edit_backup_schedule\", { defaultValue: 'Edit Backup Schedule' }) : t(\"auto.create_backup_schedule\", { defaultValue: 'Create Backup Schedule' })}"
    },
    {
        target: "{editingSchedule ? 'Update' : 'Create'}{t(\"auto.schedule\")}",
        replacement: "{editingSchedule ? t(\"auto.update\", { defaultValue: 'Update' }) : t(\"auto.create\", { defaultValue: 'Create' })}{t(\"auto.schedule\")}"
    }
]);

// App.js additional fixes if any
replaceInFile('client/src/App.js', [
    {
        target: "<span>{user?.full_name || user?.username}</span>",
        replacement: "<span>{user?.role ? t(`role.${user.role}`, { defaultValue: user?.full_name || user?.username }) : (user?.full_name || user?.username)}</span>"
    },
    {
        target: "<span>EN</span>",
        replacement: "<span>{isArabic ? 'EN' : 'ع'}</span>"
    }
]);
