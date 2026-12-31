/**
 * Export Templates System
 * Provides customizable templates for various export formats and report types
 */

const fs = require('fs').promises;
const path = require('path');

// Default export templates
const DEFAULT_TEMPLATES = {
  materials: {
    csv: {
      name: 'Materials Export',
      description: 'Standard materials list with all fields',
      headers: [
        'ID', 'Name', 'Category', 'Subcategory', 'Current Cost', 
        'Purchase Unit', 'Consumption Unit', 'Description', 'Supplier',
        'Purchase Pack Size', 'Unit Category', 'BOM Unit', 'Created At', 'Updated At'
      ],
      fields: [
        'id', 'name', 'category_name', 'subcategory_name', 'current_cost',
        'purchase_unit', 'consumption_unit', 'description', 'supplier',
        'purchase_pack_size', 'unit_category', 'bom_unit', 'created_at', 'updated_at'
      ],
      formatting: {
        currency: ['current_cost'],
        date: ['created_at', 'updated_at'],
        number: ['purchase_pack_size']
      }
    },
    excel: {
      name: 'Materials Workbook',
      description: 'Comprehensive materials report with multiple sheets',
      sheets: [
        {
          name: 'Materials',
          headers: [
            'ID', 'Name', 'Category', 'Subcategory', 'Current Cost', 
            'Purchase Unit', 'Consumption Unit', 'Description', 'Supplier'
          ],
          fields: [
            'id', 'name', 'category_name', 'subcategory_name', 'current_cost',
            'purchase_unit', 'consumption_unit', 'description', 'supplier'
          ]
        },
        {
          name: 'Cost Analysis',
          headers: ['Material', 'Current Cost', 'Category', 'Cost per Unit'],
          fields: ['name', 'current_cost', 'category_name', 'cost_per_unit']
        }
      ],
      formatting: {
        currency: ['current_cost', 'cost_per_unit'],
        styles: {
          header: { bold: true, backgroundColor: '#4472C4', fontColor: '#FFFFFF' },
          currency: { numberFormat: '$#,##0.00' },
          date: { numberFormat: 'mm/dd/yyyy' }
        }
      }
    },
    pdf: {
      name: 'Materials Report',
      description: 'Professional PDF report with charts and analysis',
      layout: 'portrait',
      sections: [
        {
          type: 'header',
          title: 'Materials Inventory Report',
          subtitle: 'Generated on {date}',
          logo: true
        },
        {
          type: 'summary',
          title: 'Summary Statistics',
          metrics: ['total_materials', 'total_categories', 'average_cost', 'total_value']
        },
        {
          type: 'table',
          title: 'Materials List',
          columns: ['name', 'category_name', 'current_cost', 'purchase_unit'],
          pageBreak: true
        },
        {
          type: 'chart',
          title: 'Cost Distribution by Category',
          chartType: 'pie',
          data: 'cost_by_category'
        }
      ]
    }
  },
  boms: {
    csv: {
      name: 'BOMs Export',
      description: 'Bill of Materials with item details',
      headers: [
        'BOM ID', 'BOM Name', 'Version', 'Material ID', 'Material Name', 
        'Quantity', 'Unit', 'Unit Cost', 'Total Cost', 'Notes'
      ],
      fields: [
        'bom_id', 'bom_name', 'version', 'material_id', 'material_name',
        'quantity', 'unit', 'unit_cost', 'total_cost', 'notes'
      ],
      formatting: {
        currency: ['unit_cost', 'total_cost'],
        number: ['quantity']
      }
    },
    excel: {
      name: 'BOM Analysis Workbook',
      description: 'Detailed BOM analysis with cost breakdowns',
      sheets: [
        {
          name: 'BOM Summary',
          headers: ['BOM Name', 'Version', 'Total Items', 'Total Cost', 'Status'],
          fields: ['name', 'version', 'item_count', 'total_cost', 'status']
        },
        {
          name: 'BOM Items',
          headers: ['BOM', 'Material', 'Quantity', 'Unit', 'Unit Cost', 'Total Cost'],
          fields: ['bom_name', 'material_name', 'quantity', 'unit', 'unit_cost', 'total_cost']
        },
        {
          name: 'Cost Analysis',
          headers: ['BOM', 'Material Cost', 'Labor Cost', 'Overhead', 'Total Cost'],
          fields: ['bom_name', 'material_cost', 'labor_cost', 'overhead_cost', 'total_cost']
        }
      ]
    }
  },
  orders: {
    csv: {
      name: 'Orders Export',
      description: 'Purchase orders with item details',
      headers: [
        'Order ID', 'Order Date', 'Supplier', 'Status', 'Material', 
        'Quantity', 'Unit Price', 'Total Price', 'Expected Delivery'
      ],
      fields: [
        'order_id', 'order_date', 'supplier', 'status', 'material_name',
        'quantity', 'unit_price', 'total_price', 'expected_delivery'
      ],
      formatting: {
        currency: ['unit_price', 'total_price'],
        date: ['order_date', 'expected_delivery'],
        number: ['quantity']
      }
    }
  },
  inventory: {
    pdf: {
      name: 'Inventory Valuation Report',
      description: 'Comprehensive inventory analysis with charts',
      layout: 'landscape',
      sections: [
        {
          type: 'header',
          title: 'Inventory Valuation Report',
          subtitle: 'As of {date}'
        },
        {
          type: 'summary',
          title: 'Key Metrics',
          metrics: ['total_items', 'total_value', 'avg_cost_per_item', 'categories_count']
        },
        {
          type: 'chart',
          title: 'Inventory Value by Category',
          chartType: 'bar',
          data: 'value_by_category'
        },
        {
          type: 'table',
          title: 'High-Value Items',
          columns: ['name', 'category_name', 'current_cost', 'total_value'],
          filter: 'high_value_items'
        }
      ]
    }
  },
  subledger_ap: {
    csv: {
      name: 'AP Subledger Statement',
      description: 'Supplier AP movements with running balance',
      headers: [
        'Entry ID', 'Posting Date', 'Currency', 'Source', 'Source ID', 'Description', 'Debit', 'Credit', 'Running Balance'
      ],
      fields: [
        'entry_id', 'posting_date', 'currency', 'source_type', 'source_id', 'description', 'debit', 'credit', 'running_balance'
      ],
      formatting: {
        currency: ['debit', 'credit', 'running_balance'],
        date: ['posting_date']
      }
    },
    excel: {
      name: 'AP Subledger Workbook',
      description: 'Supplier AP statement with movements and balances',
      sheets: [
        {
          name: 'Movements',
          headers: [
            'Entry ID', 'Posting Date', 'Currency', 'Source', 'Source ID', 'Description', 'Debit', 'Credit', 'Running Balance'
          ],
          fields: [
            'entry_id', 'posting_date', 'currency', 'source_type', 'source_id', 'description', 'debit', 'credit', 'running_balance'
          ]
        }
      ],
      formatting: {
        styles: { header: { bold: true, backgroundColor: '#4472C4', fontColor: '#FFFFFF' } },
        currency: ['debit', 'credit', 'running_balance'],
        date: ['posting_date'],
        styles: { date: { numberFormat: 'yyyy-mm-dd' } }
      }
    },
    pdf: {
      name: 'AP Subledger Report',
      description: 'Accounts Payable subledger movements with running balance',
      layout: 'portrait',
      sections: [
        {
          type: 'header',
          title: 'Accounts Payable Subledger',
          subtitle: 'Generated on {date} — {counterparty_label}: {counterparty} — Period: {from} to {to} — Mode: {mode} — Currency: {currency}'
        },
        {
          type: 'summary',
          title: 'Statement Summary',
          metrics: ['counterparty_label', 'counterparty', 'from', 'to', 'opening_balance', 'closing_balance', 'total_debit', 'total_credit', 'movements_count', 'currency', 'mode']
        },
        {
          type: 'ledger_table',
          title: 'Movements',
          columns: ['posting_date', 'source_type', 'source_id', 'description', 'currency', 'debit', 'credit', 'running_balance']
        }
      ]
    }
  },
  subledger_ar: {
    csv: {
      name: 'AR Subledger Statement',
      description: 'Customer AR movements with running balance',
      headers: [
        'Entry ID', 'Posting Date', 'Currency', 'Customer', 'Source', 'Source ID', 'Description', 'Debit', 'Credit', 'Running Balance'
      ],
      fields: [
        'entry_id', 'posting_date', 'currency', 'customer_name', 'source_type', 'source_id', 'description', 'debit', 'credit', 'running_balance'
      ],
      formatting: {
        currency: ['debit', 'credit', 'running_balance'],
        date: ['posting_date']
      }
    },
    excel: {
      name: 'AR Subledger Workbook',
      description: 'Customer AR statement with movements and balances',
      sheets: [
        {
          name: 'Movements',
          headers: [
            'Entry ID', 'Posting Date', 'Currency', 'Customer', 'Source', 'Source ID', 'Description', 'Debit', 'Credit', 'Running Balance'
          ],
          fields: [
            'entry_id', 'posting_date', 'currency', 'customer_name', 'source_type', 'source_id', 'description', 'debit', 'credit', 'running_balance'
          ]
        }
      ],
      formatting: {
        styles: { header: { bold: true, backgroundColor: '#4472C4', fontColor: '#FFFFFF' } },
        currency: ['debit', 'credit', 'running_balance'],
        date: ['posting_date'],
        styles: { date: { numberFormat: 'yyyy-mm-dd' } }
      }
    },
    pdf: {
      name: 'AR Subledger Report',
      description: 'Accounts Receivable subledger movements with running balance',
      layout: 'portrait',
      sections: [
        {
          type: 'header',
          title: 'Accounts Receivable Subledger',
          subtitle: 'Generated on {date} — {counterparty_label}: {counterparty} — Period: {from} to {to} — Mode: {mode} — Currency: {currency}'
        },
        {
          type: 'summary',
          title: 'Statement Summary',
          metrics: ['counterparty_label', 'counterparty', 'from', 'to', 'opening_balance', 'closing_balance', 'total_debit', 'total_credit', 'movements_count', 'currency', 'mode']
        },
        {
          type: 'ledger_table',
          title: 'Movements',
          columns: ['posting_date', 'customer_name', 'source_type', 'source_id', 'description', 'currency', 'debit', 'credit', 'running_balance']
        }
      ]
    }
  }
  ,
  balance_sheet: {
    pdf: {
      name: 'Balance Sheet Report',
      description: 'Assets, Liabilities, and Equity as of a date',
      layout: 'portrait',
      sections: [
        {
          type: 'header',
          title: 'Balance Sheet',
          subtitle: 'As of {as_of} — Mode: {mode} — Currency: {currency}'
        },
        {
          type: 'summary',
          title: 'Statement Summary',
          metrics: ['assets_total', 'liabilities_total', 'equity_total', 'liabilities_equity_total', 'balanced', 'currency', 'mode']
        },
        {
          type: 'table',
          title: 'Accounts',
          columns: ['section', 'code', 'name', 'closing_balance', 'currency']
        }
      ]
    }
  },
  profit_loss: {
    pdf: {
      name: 'Profit & Loss Report',
      description: 'Revenues and Expenses for the selected period',
      layout: 'portrait',
      sections: [
        {
          type: 'header',
          title: 'Profit & Loss Statement',
          subtitle: 'Period: {from} to {to} — Mode: {mode} — Currency: {currency}'
        },
        {
          type: 'summary',
          title: 'Statement Summary',
          metrics: ['revenue_total', 'expense_total', 'net_income', 'currency', 'mode', 'from', 'to']
        },
        {
          type: 'table',
          title: 'Accounts',
          columns: ['type', 'code', 'name', 'period_total', 'currency']
        }
      ]
    }
  },
  cash_flow: {
    pdf: {
      name: 'Cash Flow Report',
      description: 'Cash inflows and outflows for the selected period',
      layout: 'portrait',
      sections: [
        {
          type: 'header',
          title: 'Cash Flow Statement',
          subtitle: 'Period: {from} to {to} — Currency: {currency}'
        },
        {
          type: 'summary',
          title: 'Statement Summary',
          metrics: ['operating_inflows', 'operating_outflows', 'other_inflows', 'other_outflows', 'net_change', 'currency', 'from', 'to']
        },
        {
          type: 'table',
          title: 'Bank Movements',
          columns: ['posting_date', 'category', 'source_type', 'source_id', 'description', 'currency', 'inflow', 'outflow']
        }
      ]
    }
  }
  ,
  trial_balance: {
    csv: {
      name: 'Trial Balance Export',
      description: 'Account debits/credits and closing balances for a period',
      headers: [
        'Account Code', 'Account Name', 'Type', 'Normal Side', 'Debit', 'Credit', 'Closing Balance', 'Currency', 'From', 'To', 'Mode'
      ],
      fields: [
        'code', 'name', 'type', 'normal_side', 'total_debit', 'total_credit', 'closing_balance', 'currency', 'from', 'to', 'mode'
      ],
      formatting: {
        currency: ['total_debit', 'total_credit', 'closing_balance']
      }
    },
    excel: {
      name: 'Trial Balance Workbook',
      description: 'Period trial balance with totals',
      sheets: [
        {
          name: 'Trial Balance',
          headers: [
            'Account Code', 'Account Name', 'Type', 'Normal Side', 'Debit', 'Credit', 'Closing Balance', 'Currency', 'From', 'To', 'Mode'
          ],
          fields: [
            'code', 'name', 'type', 'normal_side', 'total_debit', 'total_credit', 'closing_balance', 'currency', 'from', 'to', 'mode'
          ]
        }
      ],
      formatting: {
        styles: { header: { bold: true, backgroundColor: '#4472C4', fontColor: '#FFFFFF' }, currency: { numberFormat: '$#,##0.00' }, date: { numberFormat: 'yyyy-mm-dd' } },
        currency: ['total_debit', 'total_credit', 'closing_balance']
      }
    },
    pdf: {
      name: 'Trial Balance Report',
      description: 'Debits, credits, and closing balances per account',
      layout: 'portrait',
      sections: [
        {
          type: 'header',
          title: 'Trial Balance',
          subtitle: 'Period: {from} to {to} — Mode: {mode} — Currency: {currency}'
        },
        {
          type: 'summary',
          title: 'Statement Summary',
          metrics: ['total_debit', 'total_credit', 'difference', 'balanced', 'currency', 'mode', 'from', 'to']
        },
        {
          type: 'table',
          title: 'Accounts',
          columns: ['code', 'name', 'type', 'normal_side', 'total_debit', 'total_credit', 'closing_balance']
        }
      ]
    }
  }
};

// Custom template storage
const TEMPLATES_DIR = path.join(__dirname, '..', 'templates');

class ExportTemplateManager {
  constructor() {
    this.templates = { ...DEFAULT_TEMPLATES };
    this.customTemplates = new Map();
  }

  /**
   * Initialize template manager and load custom templates
   */
  async initialize() {
    try {
      await fs.mkdir(TEMPLATES_DIR, { recursive: true });
      await this.loadCustomTemplates();
    } catch (error) {
      console.error('Error initializing template manager:', error);
    }
  }

  /**
   * Load custom templates from file system
   */
  async loadCustomTemplates() {
    try {
      const files = await fs.readdir(TEMPLATES_DIR);
      for (const file of files) {
        if (file.endsWith('.json')) {
          const templatePath = path.join(TEMPLATES_DIR, file);
          const templateData = await fs.readFile(templatePath, 'utf8');
          const template = JSON.parse(templateData);
          const templateId = path.basename(file, '.json');
          this.customTemplates.set(templateId, template);
        }
      }
    } catch (error) {
      console.error('Error loading custom templates:', error);
    }
  }

  /**
   * Get all available templates
   */
  getAllTemplates() {
    const allTemplates = { ...this.templates };
    
    // Add custom templates
    for (const [id, template] of this.customTemplates) {
      const [type, format] = id.split('_');
      if (!allTemplates[type]) {
        allTemplates[type] = {};
      }
      allTemplates[type][format] = template;
    }
    
    return allTemplates;
  }

  /**
   * Get template by type and format
   */
  getTemplate(type, format) {
    const customId = `${type}_${format}`;
    if (this.customTemplates.has(customId)) {
      return this.customTemplates.get(customId);
    }
    
    return this.templates[type]?.[format] || null;
  }

  /**
   * Save custom template
   */
  async saveTemplate(type, format, template) {
    const templateId = `${type}_${format}`;
    const templatePath = path.join(TEMPLATES_DIR, `${templateId}.json`);
    
    try {
      await fs.writeFile(templatePath, JSON.stringify(template, null, 2));
      this.customTemplates.set(templateId, template);
      return true;
    } catch (error) {
      console.error('Error saving template:', error);
      return false;
    }
  }

  /**
   * Delete custom template
   */
  async deleteTemplate(type, format) {
    const templateId = `${type}_${format}`;
    const templatePath = path.join(TEMPLATES_DIR, `${templateId}.json`);
    
    try {
      await fs.unlink(templatePath);
      this.customTemplates.delete(templateId);
      return true;
    } catch (error) {
      console.error('Error deleting template:', error);
      return false;
    }
  }

  /**
   * Validate template structure
   */
  validateTemplate(template, format) {
    const requiredFields = {
      csv: ['name', 'headers', 'fields'],
      excel: ['name', 'sheets'],
      pdf: ['name', 'sections']
    };

    const required = requiredFields[format];
    if (!required) {
      return { valid: false, error: 'Unsupported format' };
    }

    for (const field of required) {
      if (!template[field]) {
        return { valid: false, error: `Missing required field: ${field}` };
      }
    }

    return { valid: true };
  }

  /**
   * Apply template formatting to data
   */
  applyFormatting(data, template, format) {
    if (!template.formatting) return data;

    return data.map(row => {
      const formattedRow = { ...row };
      
      // Apply currency formatting
      if (template.formatting.currency) {
        template.formatting.currency.forEach(field => {
          if (formattedRow[field] !== undefined) {
            formattedRow[field] = this.formatCurrency(formattedRow[field]);
          }
        });
      }

      // Apply date formatting
      if (template.formatting.date) {
        template.formatting.date.forEach(field => {
          if (formattedRow[field]) {
            formattedRow[field] = this.formatDate(formattedRow[field]);
          }
        });
      }

      // Apply number formatting
      if (template.formatting.number) {
        template.formatting.number.forEach(field => {
          if (formattedRow[field] !== undefined) {
            formattedRow[field] = this.formatNumber(formattedRow[field]);
          }
        });
      }

      return formattedRow;
    });
  }

  /**
   * Format currency values
   */
  formatCurrency(value) {
    if (value === null || value === undefined) return '';
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD'
    }).format(value);
  }

  /**
   * Format date values
   */
  formatDate(value) {
    if (!value) return '';
    const date = new Date(value);
    return date.toLocaleDateString('en-US');
  }

  /**
   * Format number values
   */
  formatNumber(value) {
    if (value === null || value === undefined) return '';
    return new Intl.NumberFormat('en-US').format(value);
  }

  /**
   * Get template preview data
   */
  getTemplatePreview(type, format) {
    const template = this.getTemplate(type, format);
    if (!template) return null;

    const preview = {
      name: template.name,
      description: template.description,
      format: format.toUpperCase(),
      fields: []
    };

    switch (format) {
      case 'csv':
        preview.fields = template.headers;
        break;
      case 'excel':
        preview.sheets = template.sheets.map(sheet => ({
          name: sheet.name,
          fields: sheet.headers
        }));
        break;
      case 'pdf':
        preview.sections = template.sections.map(section => ({
          type: section.type,
          title: section.title
        }));
        break;
    }

    return preview;
  }

  /**
   * Clone template for customization
   */
  cloneTemplate(type, format, newName) {
    const template = this.getTemplate(type, format);
    if (!template) return null;

    const cloned = JSON.parse(JSON.stringify(template));
    cloned.name = newName;
    cloned.description = `Custom template based on ${template.name}`;
    
    return cloned;
  }
}

// Export singleton instance
const templateManager = new ExportTemplateManager();

module.exports = {
  ExportTemplateManager,
  templateManager,
  DEFAULT_TEMPLATES
};