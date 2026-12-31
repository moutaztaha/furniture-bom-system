import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Table, Button, Modal, Form, Input, InputNumber, Select, message, Popconfirm, Popover, Space, Upload, Row, Col, Statistic, Card, Typography, Slider, Collapse, Divider, Tag, Tooltip, Checkbox } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, UploadOutlined, DownloadOutlined, HistoryOutlined, SearchOutlined, FilterOutlined, ClearOutlined, DatabaseOutlined, SettingOutlined, ReloadOutlined } from '@ant-design/icons';
import api, { materialsAPI, categoriesAPI, downloadFile, resolveImageUrl } from '../services/api';
// import useSavedView from '../hooks/useSavedView';
import authService from '../services/authService';
import logger from '../utils/logger';
import { useDebounce } from '../hooks/useDebounce';
import FormField, { FormSection } from './common/FormField';
import { materialValidationRules, validateForm, showValidationError } from '../utils/validation';
import { useAuth } from '../context/AuthContext';
import { useLocalization } from '../context/LocalizationContext';
const {
  Title,
  Text
} = Typography;
const {
  TextArea
} = Input;
const {
  Option
} = Select;

// Unit categories and their available units
const UNIT_CATEGORIES = {
  COUNT: {
    name: 'Count/Pieces',
    units: ['pcs', 'each', 'units', 'items', 'pieces', 'holes']
  },
  LENGTH: {
    name: 'Length',
    units: ['mm', 'cm', 'm', 'in', 'ft', 'yd']
  },
  AREA: {
    name: 'Area',
    units: ['mm²', 'cm²', 'm²', 'in²', 'ft²', 'yd²']
  },
  TIME: {
    name: 'Time',
    units: ['min', 'hour']
  },
  VOLUME: {
    name: 'Volume',
    units: ['ml', 'l', 'cm³', 'm³', 'fl oz', 'pt', 'qt', 'gal']
  },
  WEIGHT: {
    name: 'Weight',
    units: ['mg', 'g', 'kg', 'oz', 'lb', 'ton']
  },
  PACKAGING: {
    name: 'Packaging',
    units: ['pack', 'box', 'case', 'pallet', 'roll', 'sheet', 'bottle', 'bundle', 'tube', 'bag', 'carton', 'drum']
  },
  CUSTOM: {
    name: 'Custom',
    units: []
  }
};

// Flat list of ALL units from all categories (for unrestricted dropdowns)
const ALL_UNITS = [...new Set(Object.values(UNIT_CATEGORIES).flatMap(c => c.units))];

// Helper: client-side unit conversion for display (keeps UI independent of backend utils)
const UNIT_FACTORS = {
  WEIGHT: {
    base: 'g',
    units: {
      mg: 0.001,
      g: 1,
      kg: 1000,
      oz: 28.3495,
      lb: 453.592,
      ton: 1000000
    }
  },
  VOLUME: {
    base: 'ml',
    units: {
      ml: 1,
      l: 1000,
      gal: 3785.41,
      qt: 946.353,
      pt: 473.176,
      'fl oz': 29.5735
    }
  },
  LENGTH: {
    base: 'mm',
    units: {
      mm: 1,
      cm: 10,
      m: 1000,
      in: 25.4,
      ft: 304.8,
      yd: 914.4
    }
  },
  AREA: {
    base: 'sq_mm',
    units: {
      'sq_mm': 1,
      'sq_cm': 100,
      'sq_m': 1000000,
      'sq_in': 645.16,
      'sq_ft': 92903.04
    }
  },
  TIME: {
    base: 'min',
    units: {
      min: 1,
      hour: 60
    }
  },
  COUNT: {
    base: 'pcs',
    units: {
      pcs: 1,
      pair: 2,
      dozen: 12,
      gross: 144,
      hundred: 100,
      thousand: 1000,
      holes: 1
    }
  },
  PACKAGING: {
    base: 'unit',
    units: {
      unit: 1,
      pack: 1,
      box: 1,
      case: 1,
      pallet: 1,
      roll: 1,
      sheet: 1,
      bottle: 1,
      bundle: 1,
      tube: 1,
      bag: 1,
      carton: 1,
      drum: 1
    }
  }
};
const findCategoryForUnitDisplay = unit => {
  for (const [cat, data] of Object.entries(UNIT_FACTORS)) {
    if (Object.prototype.hasOwnProperty.call(data.units, unit)) return cat;
  }
  return null;
};
const tryConvertUnitsDisplay = (value, fromUnit, toUnit) => {
  if (!fromUnit || !toUnit) return null;
  if (fromUnit === toUnit) return value;
  const catA = findCategoryForUnitDisplay(fromUnit);
  const catB = findCategoryForUnitDisplay(toUnit);
  if (!catA || catA !== catB) return null;
  const fromFactor = UNIT_FACTORS[catA].units[fromUnit];
  const toFactor = UNIT_FACTORS[catA].units[toUnit];
  return value * fromFactor / toFactor;
};

// Try to auto-calculate conversion factor between two units (returns null for cross-category)
const autoConversionFactor = (fromUnit, toUnit) => {
  if (!fromUnit || !toUnit || fromUnit === toUnit) return fromUnit === toUnit ? 1 : null;
  const catA = findCategoryForUnitDisplay(fromUnit);
  const catB = findCategoryForUnitDisplay(toUnit);
  if (!catA || catA !== catB) return null; // cross-category — user must enter manually
  return UNIT_FACTORS[catA].units[fromUnit] / UNIT_FACTORS[catA].units[toUnit];
};
const unitDisplayName = unit => {
  const names = {
    mg: 'Milligrams',
    g: 'Grams',
    kg: 'Kilograms',
    oz: 'Ounces',
    lb: 'Pounds',
    ton: 'Tons',
    ml: 'Milliliters',
    l: 'Liters',
    gal: 'Gallons',
    qt: 'Quarts',
    pt: 'Pints',
    'fl oz': 'Fluid Ounces',
    mm: 'Millimeters',
    cm: 'Centimeters',
    m: 'Meters',
    in: 'Inches',
    ft: 'Feet',
    yd: 'Yards',
    pcs: 'Pieces',
    pair: 'Pairs',
    dozen: 'Dozen',
    gross: 'Gross',
    hundred: 'Hundred',
    thousand: 'Thousand',
    holes: 'Holes',
    min: 'Minutes',
    hour: 'Hours',
    unit: 'Unit',
    pack: 'Pack',
    box: 'Box',
    case: 'Case',
    pallet: 'Pallet',
    roll: 'Roll',
    sheet: 'Sheet',
    bottle: 'Bottle',
    bundle: 'Bundle',
    tube: 'Tube',
    bag: 'Bag',
    carton: 'Carton',
    drum: 'Drum',
    'sq_mm': 'Square Millimeters',
    'sq_cm': 'Square Centimeters',
    'sq_m': 'Square Meters',
    'sq_in': 'Square Inches',
    'sq_ft': 'Square Feet'
  };
  return names[unit] || unit;
};

// Build conversion text for table display using the new stock-unit-based system
const buildConversionText = material => {
  const stockUnit = material.stock_unit || material.consumption_unit;
  const purchaseUnit = material.purchase_unit;
  const issueUnit = material.issue_unit;
  const bomUnit = material.bom_unit;
  const pts = Number(material.purchase_to_stock || 1);
  const its = Number(material.issue_to_stock || 1);
  const bts = Number(material.bom_to_stock || 1);
  if (!stockUnit) return '-';
  const parts = [];
  if (purchaseUnit && purchaseUnit !== stockUnit) parts.push(`1 ${purchaseUnit} = ${pts} ${stockUnit}`);
  if (issueUnit && issueUnit !== stockUnit) parts.push(`1 ${issueUnit} = ${its} ${stockUnit}`);
  if (bomUnit && bomUnit !== stockUnit) parts.push(`1 ${bomUnit} = ${bts} ${stockUnit}`);
  return parts.length ? parts.join(' | ') : `Stock: ${stockUnit}`;
};
const Materials = () => {
  const {
    t
  } = useLocalization();
  const [addInvModalVisible, setAddInvModalVisible] = useState(false);
  const [materialForInventory, setMaterialForInventory] = useState(null);
  const [addInvForm] = Form.useForm();
  const [inventoryIds, setInventoryIds] = useState(new Set());
  useEffect(() => {
    const loadInventoryIds = async () => {
      try {
        const {
          data
        } = await api.get('/inventory');
        setInventoryIds(new Set((Array.isArray(data) ? data : []).map(i => i.material_id)));
      } catch (_) { }
    };
    loadInventoryIds();
  }, []);
  const {
    hasPermission
  } = useAuth();
  const [materials, setMaterials] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState(null);
  const [form] = Form.useForm();
  const [uploadModalVisible, setUploadModalVisible] = useState(false);
  const [priceHistoryModalVisible, setPriceHistoryModalVisible] = useState(false);
  const [selectedMaterialHistory, setSelectedMaterialHistory] = useState([]);
  const [availableUnits, setAvailableUnits] = useState(UNIT_CATEGORIES.COUNT.units);
  const [formValues, setFormValues] = useState({}); // Track form values for conversion ratio
  const [uploadedImagePath, setUploadedImagePath] = useState('');
  const [imagePreviewVisible, setImagePreviewVisible] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState('');
  const [previewImageTitle, setPreviewImageTitle] = useState('');
  const [autoCreateMissing, setAutoCreateMissing] = useState(false);

  // Watch form values for dynamic updates
  const categoryId = Form.useWatch('category_id', form);

  // Search and filtering state
  const [searchText, setSearchText] = useState('');
  const [searchVisible, setSearchVisible] = useState(false);
  const [searchFilters, setSearchFilters] = useState({
    categoryId: null,
    subcategoryId: null,
    costRange: [0, 1000],
    minCost: null,
    maxCost: null
  });

  // Column visibility preference state
  const COLUMN_PREF_KEY = 'materials.columns';
  const [visibleColumnKeys, setVisibleColumnKeys] = useState([]);
  const [columnsMenuOpen, setColumnsMenuOpen] = useState(false);

  // Load column visibility preference on mount
  useEffect(() => {
    const loadPreferences = async () => {
      try {
        const {
          data
        } = await api.get(`/preferences/${COLUMN_PREF_KEY}`);
        if (data && Array.isArray(data.value)) {
          setVisibleColumnKeys(data.value);
        } else {
          // Fallback to localStorage if no server pref found
          const saved = localStorage.getItem(COLUMN_PREF_KEY);
          if (saved) {
            const parsed = JSON.parse(saved);
            if (Array.isArray(parsed)) setVisibleColumnKeys(parsed);
          }
        }
      } catch (err) {
        console.error('Failed to load column preferences from server', err);
        // Fallback to localStorage on error
        const saved = localStorage.getItem(COLUMN_PREF_KEY);
        if (saved) {
          try {
            const parsed = JSON.parse(saved);
            if (Array.isArray(parsed)) setVisibleColumnKeys(parsed);
          } catch (e) { }
        }
      }
    };
    loadPreferences();
  }, []);
  const handleToggleColumn = useCallback(async (key, checked) => {
    const next = checked ? Array.from(new Set([...visibleColumnKeys, key])) : visibleColumnKeys.filter(k => k !== key);
    setVisibleColumnKeys(next);
    try {
      // Save to server
      await api.put(`/preferences/${COLUMN_PREF_KEY}`, {
        value: next
      });
      // Also sync to local storage for offline fallback
      localStorage.setItem(COLUMN_PREF_KEY, JSON.stringify(next));
      message.success('Column visibility saved');
    } catch (err) {
      console.error('Failed to save column preference', err);
      // Fallback save locally
      localStorage.setItem(COLUMN_PREF_KEY, JSON.stringify(next));
      message.warning('Saved locally (server sync failed)');
    }
  }, [visibleColumnKeys]);
  const handleSelectAll = useCallback(async allKeys => {
    setVisibleColumnKeys(allKeys);
    try {
      await api.put(`/preferences/${COLUMN_PREF_KEY}`, {
        value: allKeys
      });
      localStorage.setItem(COLUMN_PREF_KEY, JSON.stringify(allKeys));
      message.success('Column visibility saved');
    } catch (err) {
      console.error('Failed to save column preference', err);
      localStorage.setItem(COLUMN_PREF_KEY, JSON.stringify(allKeys));
    }
  }, []);
  const handleResetColumns = useCallback(async allKeys => {
    await handleSelectAll(allKeys);
  }, [handleSelectAll]);

  // Pagination state
  const [pagination, setPagination] = useState({
    current: 1,
    pageSize: 10,
    total: 0,
    showSizeChanger: true,
    showQuickJumper: true,
    showTotal: (total, range) => `${range[0]}-${range[1]} of ${total} materials`
  });

  // Debounced search (slightly higher to reduce overlapping requests)
  const debouncedSearchText = useDebounce(searchText, 350);

  // Track in-flight request to cancel stale ones
  const requestControllerRef = useRef(null);

  // Load materials data with pagination and search
  const loadMaterials = useCallback(async (params = {}) => {
    try {
      setLoading(true);

      // Cancel previous request if still in-flight
      if (requestControllerRef.current) {
        try {
          requestControllerRef.current.abort();
        } catch (_) { }
      }
      const controller = new AbortController();
      requestControllerRef.current = controller;
      const requestParams = {
        page: params.page ?? 1,
        pageSize: params.pageSize ?? 10,
        search: params.search !== undefined ? params.search : debouncedSearchText,
        sortField: params.sortField,
        sortOrder: params.sortOrder,
        ...searchFilters,
        ...params.filters
      };

      // Clean up undefined/null values
      Object.keys(requestParams).forEach(key => {
        if (requestParams[key] === null || requestParams[key] === undefined || requestParams[key] === '') {
          delete requestParams[key];
        }
      });
      const response = await materialsAPI.getAll(requestParams, {
        signal: controller.signal
      });
      logger.api('GET', '/api/materials', {
        responseSize: response.data?.data?.length || 0
      });
      const materialsData = response.data?.data || response.data || [];
      const enriched = materialsData.map(m => ({
        ...m,
        conversion_text: buildConversionText(m)
      }));
      setMaterials(enriched);
      logger.debug('Materials loaded successfully', {
        count: materialsData.length,
        isArray: Array.isArray(materialsData)
      });
      setPagination(prev => ({
        ...prev,
        current: response.data.pagination?.current || params.page || prev.current,
        total: response.data.pagination?.total || (Array.isArray(materialsData) ? materialsData.length : 0),
        pageSize: response.data.pagination?.pageSize || params.pageSize || prev.pageSize
      }));
    } catch (error) {
      if (error?.name === 'CanceledError' || error?.name === 'AbortError') {
        // Swallow cancellation errors
        return;
      }
      console.error('Error loading materials:', error);
      message.error('Failed to load materials');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearchText, searchFilters]);

  // Load categories data
  const loadCategories = async () => {
    try {
      const response = await categoriesAPI.getCategories();
      setCategories(response.data);
    } catch (error) {
      console.error('Error loading categories:', error);
      message.error('Failed to load categories');
    }
  };

  // Initial data loading (guard against React 18 StrictMode double-call)
  const didInit = useRef(false);
  useEffect(() => {
    if (didInit.current) return;
    didInit.current = true;
    loadCategories();
    loadMaterials({
      page: 1,
      pageSize: 10
    });
  }, []);

  // Single effect for search and filters changes
  useEffect(() => {
    loadMaterials({
      search: debouncedSearchText,
      page: 1,
      pageSize: pagination.pageSize
    });
  }, [debouncedSearchText, searchFilters, pagination.pageSize]);

  // Handle search functionality
  const handleSearch = useCallback(searchValue => {
    setSearchText(searchValue);
    setPagination(prev => ({
      ...prev,
      current: 1
    }));
  }, []);

  // Handle table changes (pagination, sorting, filtering)
  const handleTableChange = useCallback((paginationConfig, filters, sorter) => {
    const params = {
      page: paginationConfig.current,
      pageSize: paginationConfig.pageSize
    };
    if (sorter.field) {
      params.sortField = sorter.field;
      params.sortOrder = sorter.order === 'ascend' ? 'asc' : 'desc';
    }
    loadMaterials(params);
  }, [loadMaterials]);

  // Handle advanced filters
  const handleFilterChange = useCallback((filterType, value) => {
    setSearchFilters(prev => {
      const newFilters = {
        ...prev,
        [filterType]: value
      };

      // Handle cost range
      if (filterType === 'costRange') {
        newFilters.minCost = value[0];
        newFilters.maxCost = value[1];
      }
      return newFilters;
    });
    setPagination(prev => ({
      ...prev,
      current: 1
    }));
  }, []);

  // Clear all filters
  const clearFilters = useCallback(() => {
    setSearchText('');
    setSearchFilters({
      categoryId: null,
      subcategoryId: null,
      costRange: [0, 1000],
      minCost: null,
      maxCost: null
    });
    setPagination(prev => ({
      ...prev,
      current: 1
    }));
  }, []);

  // One-time full reset of Materials filters and pagination
  const resetMaterialsFilters = useCallback(() => {
    setSearchVisible(false);
    setSearchText('');
    setSearchFilters({
      categoryId: null,
      subcategoryId: null,
      costRange: [0, 1000],
      minCost: null,
      maxCost: null
    });
    setPagination(prev => ({
      ...prev,
      current: 1,
      pageSize: 10
    }));
    // Trigger a fresh load with defaults
    loadMaterials({
      page: 1,
      pageSize: 10
    });
    message.success('Materials filters reset. Listing reloaded.');
  }, [loadMaterials]);

  // Toggle search visibility
  const handleSearchToggle = useCallback(() => {
    setSearchVisible(prev => !prev);
  }, []);

  // Handle create/update material
  const handleSubmit = async values => {
    try {
      // Validate form first
      const validation = await validateForm(form);
      if (!validation.isValid) {
        showValidationError(validation.errors);
        return;
      }

      // Use uploaded image path if available, otherwise use existing image_path
      const materialData = {
        ...values,
        image_path: uploadedImagePath || values.image_path
      };
      if (editingMaterial) {
        await materialsAPI.update(editingMaterial.id, materialData);
        message.success('Material updated successfully');
      } else {
        await materialsAPI.create(materialData);
        message.success('Material created successfully');
      }
      setModalVisible(false);
      setEditingMaterial(null);
      setUploadedImagePath('');
      form.resetFields();
      loadMaterials({
        page: pagination.current,
        pageSize: pagination.pageSize
      });
    } catch (error) {
      console.error('Error saving material:', error);
      message.error(error.response?.data?.error || 'Failed to save material');
    }
  };

  // Handle delete material
  const handleDelete = useCallback(async id => {
    try {
      await materialsAPI.delete(id);
      message.success('Material deleted successfully');
      loadMaterials({
        page: pagination.current,
        pageSize: pagination.pageSize
      });
    } catch (error) {
      const status = error?.response?.status;
      const serverMsg = error?.response?.data?.error;
      // Log expected client errors as warnings to avoid error monitor noise
      if (status && status < 500) {
        console.warn('Material delete client error:', {
          status,
          message: serverMsg || error.message
        });
      } else {
        console.error('Error deleting material:', error);
      }
      if (status === 409) {
        const usage = error?.response?.data?.usage_count;
        const suffix = usage ? ` (used in ${usage} BOM${usage > 1 ? 's' : ''})` : '';
        message.error(`${serverMsg || 'Cannot delete material that is used in BOMs'}${suffix}`);
      } else if (status === 404) {
        message.error('Material not found');
      } else {
        message.error(serverMsg || 'Failed to delete material');
      }
    }
  }, [loadMaterials]);

  // Handle unit category change
  const handleUnitCategoryChange = category => {
    // Safely access units with fallback
    const categoryData = UNIT_CATEGORIES[category];
    if (categoryData && categoryData.units) {
      setAvailableUnits(categoryData.units);
    } else {
      setAvailableUnits(UNIT_CATEGORIES.COUNT.units); // Fallback to COUNT units
    }

    // Reset unit fields when category changes
    form.setFieldsValue({
      stock_unit: undefined,
      purchase_unit: undefined,
      issue_unit: undefined,
      bom_unit: undefined,
      purchase_to_stock: 1,
      issue_to_stock: 1,
      bom_to_stock: 1
    });

    // Update form values state
    setFormValues(form.getFieldsValue());
  };

  // Auto-calculate conversion factor when unit selections change
  const handleUnitChange = (field, value) => {
    const vals = form.getFieldsValue();
    vals[field] = value;
    const stockUnit = vals.stock_unit;
    if (stockUnit) {
      if (field === 'purchase_unit' || field === 'stock_unit') {
        const auto = autoConversionFactor(vals.purchase_unit, stockUnit);
        if (auto !== null) form.setFieldsValue({
          purchase_to_stock: auto
        });
      }
      if (field === 'issue_unit' || field === 'stock_unit') {
        const auto = autoConversionFactor(vals.issue_unit, stockUnit);
        if (auto !== null) form.setFieldsValue({
          issue_to_stock: auto
        });
      }
      if (field === 'bom_unit' || field === 'stock_unit') {
        const auto = autoConversionFactor(vals.bom_unit, stockUnit);
        if (auto !== null) form.setFieldsValue({
          bom_to_stock: auto
        });
      }
    }
    setFormValues(form.getFieldsValue());
  };

  // Handle form value changes
  const handleFormValuesChange = (changedValues, allValues) => {
    // Keep consumption_unit in sync with stock_unit for backward compatibility
    if (changedValues.stock_unit) {
      allValues.consumption_unit = changedValues.stock_unit;
      form.setFieldsValue({
        consumption_unit: changedValues.stock_unit
      });
    }
    setFormValues(allValues);
  };

  // Handle edit material
  const handleEdit = useCallback(material => {
    setEditingMaterial(material);
    setUploadedImagePath(''); // Reset uploaded image path when editing

    // Set available units based on material's unit category
    const unitCategory = material.unit_category || 'COUNT';

    // Safely access units with fallback
    const categoryData = UNIT_CATEGORIES[unitCategory];
    if (categoryData && categoryData.units) {
      setAvailableUnits(categoryData.units);
    } else {
      setAvailableUnits(UNIT_CATEGORIES.COUNT.units); // Fallback to COUNT units
    }

    // Parse custom conversions if they exist
    let customConversions = {};
    try {
      customConversions = JSON.parse(material.custom_conversions || '{}');
    } catch (error) {
      console.warn('Error parsing custom conversions:', error);
    }
    const editValues = {
      name: material.name,
      current_cost: material.current_cost,
      unit: material.unit,
      description: material.description,
      brand: material.brand,
      category_id: material.category_id,
      subcategory_id: material.subcategory_id,
      material_category: material.material_category || 'PRODUCTION',
      consumption_unit: material.stock_unit || material.consumption_unit,
      stock_unit: material.stock_unit || material.consumption_unit,
      issue_unit: material.issue_unit || material.consumption_unit,
      unit_category: unitCategory,
      bom_unit: material.bom_unit || material.consumption_unit,
      purchase_unit: material.purchase_unit || material.consumption_unit,
      purchase_pack_size: material.purchase_pack_size || 1,
      purchase_to_stock: material.purchase_to_stock || 1,
      issue_to_stock: material.issue_to_stock || 1,
      bom_to_stock: material.bom_to_stock || 1,
      custom_conversions: JSON.stringify(customConversions, null, 2)
    };
    form.setFieldsValue(editValues);
    setFormValues(editValues);
    setModalVisible(true);
  }, [form]);

  // Handle Excel import
  const handleExcelImport = async file => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('autoCreate', autoCreateMissing ? 'true' : 'false');
    try {
      const response = await materialsAPI.importExcelWithImages(formData);
      const imported = response?.data?.imported ?? 0;
      const updated = response?.data?.updated ?? 0;
      const total = response?.data?.total_processed ?? null;
      const autoCreated = response?.data?.auto_created;
      message.success(`Imported ${imported}, updated ${updated}${total != null ? ` (processed ${total})` : ''}`);
      if (autoCreated && (autoCreated.categories || autoCreated.subcategories)) {
        message.info(`Auto-created: ${autoCreated.categories || 0} categories, ${autoCreated.subcategories || 0} subcategories`);
      }
      const errors = Array.isArray(response?.data?.errors) ? response.data.errors : [];
      if (errors.length > 0) {
        console.warn('Import validation errors:', errors);
        message.warning(`Some rows were rejected: ${errors.slice(0, 5).join('; ')}`);
      }
      setUploadModalVisible(false);
      loadMaterials({
        page: pagination.current,
        pageSize: pagination.pageSize
      });
    } catch (error) {
      console.error('Error importing Excel:', error);
      const serverErr = error?.response?.data;
      const errMsg = serverErr?.error || 'Failed to import Excel file';
      const details = Array.isArray(serverErr?.errors) ? serverErr.errors.slice(0, 5).join('; ') : null;
      message.error(details ? `${errMsg}: ${details}` : errMsg);
    }
    return false; // Prevent default upload behavior
  };

  // Delete ALL materials action
  const handleDeleteAllMaterials = async () => {
    try {
      await materialsAPI.deleteAll();
      message.success('All materials deleted successfully');
      loadMaterials({
        page: pagination.current,
        pageSize: pagination.pageSize
      });
    } catch (error) {
      console.error('Error deleting all materials:', error);
      const errMsg = error?.response?.data?.error || 'Failed to delete all materials';
      message.error(errMsg);
    }
  };

  // Handle Reset & Import (Excel with images)
  const [resetImportModalVisible, setResetImportModalVisible] = useState(false);
  const [autoCreateMissingReset, setAutoCreateMissingReset] = useState(true);
  const handleResetImportExcelWithImages = async file => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('autoCreate', autoCreateMissingReset ? 'true' : 'false');
    formData.append('reset', 'true');
    try {
      const response = await materialsAPI.resetImportExcelWithImages(formData);
      const imported = response?.data?.imported ?? 0;
      const total = response?.data?.total_processed ?? null;
      const autoCreated = response?.data?.auto_created;
      message.success(`Reset complete. Imported ${imported}${total != null ? ` (processed ${total})` : ''}.`);
      if (autoCreated && (autoCreated.categories || autoCreated.subcategories)) {
        message.info(`Auto-created: ${autoCreated.categories || 0} categories, ${autoCreated.subcategories || 0} subcategories`);
      }
      const errors = Array.isArray(response?.data?.errors) ? response.data.errors : [];
      if (errors.length > 0) {
        console.warn('Reset & Import validation errors:', errors);
        message.warning(`Some rows were rejected: ${errors.slice(0, 5).join('; ')}`);
      }
      setResetImportModalVisible(false);
      loadMaterials({
        page: pagination.current,
        pageSize: pagination.pageSize
      });
    } catch (error) {
      console.error('Error in Reset & Import:', error);
      const serverErr = error?.response?.data;
      const errMsg = serverErr?.error || 'Failed to reset & import materials';
      const details = Array.isArray(serverErr?.errors) ? serverErr.errors.slice(0, 5).join('; ') : null;
      message.error(details ? `${errMsg}: ${details}` : errMsg);
    }
    return false; // Prevent default upload behavior
  };

  // Image export sizing (pixels): single picker controls both width and height
  const [imgMaxWidth, setImgMaxWidth] = useState(120);
  const [imgMaxHeight, setImgMaxHeight] = useState(120);
  const handleExportExcelWithImages = async () => {
    try {
      // Use shared API client and download helper; pass size params
      const response = await api.get('/exports/materials/excel-with-images', {
        params: {
          maxWidth: imgMaxWidth,
          maxHeight: imgMaxHeight
        },
        responseType: 'arraybuffer'
      });

      // Try to honor server-provided filename; fallback to timestamped name
      const disposition = response.headers?.['content-disposition'] || '';
      const match = /filename="?([^";]+)"?/i.exec(disposition);
      const fallback = `materials_with_images_${imgMaxWidth}x${imgMaxHeight}_${new Date().toISOString().replace(/[:.]/g, '-')}.xlsx`;
      const filename = match?.[1] || fallback;
      downloadFile(response.data, filename);
      message.success('Exported materials with images');
    } catch (e) {
      console.error('Export (images) failed:', e);
      message.error('Failed to export materials with images');
    }
  };

  // Handle view price history
  const handleViewPriceHistory = useCallback(async material => {
    try {
      const response = await materialsAPI.getPriceHistory(material.id);
      setSelectedMaterialHistory(response.data);
      setPriceHistoryModalVisible(true);
    } catch (error) {
      console.error('Error loading price history:', error);
      message.error('Failed to load price history');
    }
  }, []);

  // Handle image upload
  const handleImageUpload = async file => {
    const formData = new FormData();
    formData.append('image', file);
    try {
      const response = await fetch('/api/upload/image', {
        method: 'POST',
        body: formData
      });
      if (response.ok) {
        const data = await response.json();
        setUploadedImagePath(data.imagePath);
        message.success('Image uploaded successfully!');
      } else {
        message.error('Failed to upload image');
      }
    } catch (error) {
      console.error('Error uploading image:', error);
      message.error('Error uploading image');
    }
    return false; // Prevent default upload behavior
  };

  // Handle image preview
  const handleImagePreview = useCallback((imagePath, materialName) => {
    setPreviewImageUrl(resolveImageUrl(imagePath));
    setPreviewImageTitle(materialName);
    setImagePreviewVisible(true);
  }, []);

  // ... existing code ...
  const handleAddToInventory = useCallback(material => {
    setMaterialForInventory(material);
    setAddInvModalVisible(true);
    addInvForm.setFieldsValue({
      current_stock: 0,
      minimum_stock: 0,
      reorder_point: 0,
      maximum_stock: null,
      location: '',
      bin_location: ''
    });
  }, [addInvForm]);
  const handleAddInventorySubmit = async () => {
    try {
      const values = await addInvForm.validateFields();
      const {
        current_stock,
        minimum_stock,
        reorder_point,
        maximum_stock,
        location,
        bin_location
      } = values;
      const response = await fetch(`/api/inventory/material/${materialForInventory.id}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          current_stock: Number(current_stock) || 0,
          minimum_stock: Number(minimum_stock) || 0,
          reorder_point: Number(reorder_point) || 0,
          maximum_stock: maximum_stock !== undefined && maximum_stock !== null ? Number(maximum_stock) : null,
          location: location || null,
          bin_location: bin_location || null,
          unit_cost: materialForInventory?.current_cost || null
        })
      });
      if (response.status === 409) {
        message.info('Material is already in inventory');
        setAddInvModalVisible(false);
        addInvForm.resetFields();
        setInventoryIds(prev => new Set([...prev, materialForInventory.id]));
        return;
      }
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to add to inventory');
      }
      message.success('Material added to inventory');
      setAddInvModalVisible(false);
      addInvForm.resetFields();
      setInventoryIds(prev => new Set([...prev, materialForInventory.id]));
    } catch (e) {
      message.error(e.message || 'Error adding to inventory');
    }
  };
  const columns = useMemo(() => [{
    title: t('common.view'),
    dataIndex: 'image_path',
    key: 'image_path',
    width: 80,
    render: (imagePath, record) => {
      return imagePath ? <img loading="lazy" src={resolveImageUrl(imagePath)} alt="Material" style={{
        width: 50,
        height: 50,
        objectFit: 'cover',
        borderRadius: 4,
        border: '1px solid #d9d9d9',
        cursor: 'pointer'
      }} onClick={() => handleImagePreview(imagePath, record.name)} /> : <div style={{
        width: 50,
        height: 50,
        backgroundColor: '#f5f5f5',
        borderRadius: 4,
        border: '1px solid #d9d9d9',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#bfbfbf'
      }}>{t("auto.no_image_1")}</div>;
    }
  }, {
    title: t('common.name'),
    dataIndex: 'name',
    key: 'name',
    sorter: true,
    sortDirections: ['ascend', 'descend'],
    render: text => <Text strong>{text}</Text>
  }, {
    title: t('materials.brand'),
    dataIndex: 'brand',
    key: 'brand',
    sorter: true,
    sortDirections: ['ascend', 'descend'],
    render: text => text ? <Tag color="geekblue">{text}</Tag> : <Text type="secondary">{t('common.none')}</Text>
  }, {
    title: t('common.category'),
    dataIndex: 'category_name',
    key: 'category_name',
    sorter: true,
    sortDirections: ['ascend', 'descend'],
    render: text => text ? <Tag color="green">{text}</Tag> : <Text type="secondary">{t('common.none')}</Text>
  }, {
    title: t('common.subcategory'),
    dataIndex: 'subcategory_name',
    key: 'subcategory_name',
    sorter: true,
    sortDirections: ['ascend', 'descend'],
    render: text => text ? <Tag color="blue">{text}</Tag> : <Text type="secondary">{t('common.none')}</Text>
  }, {
    title: t('materials.currentCost'),
    dataIndex: 'current_cost',
    key: 'current_cost',
    sorter: true,
    sortDirections: ['ascend', 'descend'],
    render: cost => <Text style={{
      color: '#1890ff',
      fontWeight: 'bold'
    }}>
      ${(parseFloat(cost) || 0).toFixed(2)}
    </Text>
  }, {
    title: t('materials.purchaseUnit'),
    dataIndex: 'purchase_unit',
    key: 'purchase_unit',
    render: (unit, record) => <Tag color="purple">{unit || record.unit || '-'}</Tag>
  }, {
    title: t("auto.stock_unit"),
    dataIndex: 'stock_unit',
    key: 'stock_unit',
    render: (unit, record) => <Tag color="blue">{unit || record.consumption_unit || '-'}</Tag>
  }, {
    title: t("auto.issue_unit"),
    dataIndex: 'issue_unit',
    key: 'issue_unit',
    render: unit => <Tag color="cyan">{unit || '-'}</Tag>
  }, {
    title: t("auto.bom_unit_1"),
    dataIndex: 'bom_unit',
    key: 'bom_unit',
    render: unit => <Tag color="green">{unit || '-'}</Tag>
  }, {
    title: t('materials.conversionRatio'),
    key: 'conversion_ratio',
    render: (_, record) => <Text type="secondary" style={{
      fontSize: '12px'
    }}>
      {buildConversionText(record)}
    </Text>
  }, {
    title: t("auto.type"),
    dataIndex: 'material_category',
    key: 'material_category',
    width: 130,
    render: cat => {
      const labels = {
        PRODUCTION: {
          color: 'blue',
          text: 'Production'
        },
        CONSUMABLE_TOOL: {
          color: 'orange',
          text: 'Tool'
        },
        MAINTENANCE: {
          color: 'purple',
          text: 'Maintenance'
        },
        LUBRICANT: {
          color: 'gold',
          text: 'Lubricant'
        },
        CLEANING: {
          color: 'cyan',
          text: 'Cleaning'
        }
      };
      const info = labels[cat] || labels.PRODUCTION;
      return <Tag color={info.color}>{info.text}</Tag>;
    },
    filters: [{
      text: 'Production',
      value: 'PRODUCTION'
    }, {
      text: 'Consumable Tool',
      value: 'CONSUMABLE_TOOL'
    }, {
      text: 'Maintenance',
      value: 'MAINTENANCE'
    }, {
      text: 'Lubricant',
      value: 'LUBRICANT'
    }, {
      text: 'Cleaning',
      value: 'CLEANING'
    }],
    onFilter: (value, record) => (record.material_category || 'PRODUCTION') === value
  }, {
    title: t('common.description'),
    dataIndex: 'description',
    key: 'description',
    ellipsis: true,
    render: text => <Tooltip title={text}>
      <Text type="secondary">{text || t('common.noData')}</Text>
    </Tooltip>
  }, {
    title: t('common.updatedAt'),
    dataIndex: 'updated_at',
    key: 'updated_at',
    sorter: true,
    sortDirections: ['ascend', 'descend'],
    render: date => new Date(date).toLocaleDateString()
  }, {
    title: t('common.actions'),
    key: 'actions',
    width: 260,
    render: (_, record) => <Space>
      {hasPermission('update_materials') && <Tooltip title={t('materials.editMaterial')}>
        <Button type="primary" size="small" icon={<EditOutlined />} onClick={() => handleEdit(record)} />
      </Tooltip>}

      <Tooltip title={t('materials.priceHistory')}>
        <Button size="small" icon={<HistoryOutlined />} onClick={() => handleViewPriceHistory(record)} />
      </Tooltip>

      {inventoryIds.has(record.id) ? <Tag color="green">{t('inventory.inInventory')}</Tag> : <Tooltip title={t('inventory.addToInventory')}>
        <Button size="small" icon={<DatabaseOutlined />} onClick={() => handleAddToInventory(record)} />
      </Tooltip>}

      {hasPermission('delete_materials') && null}
    </Space>
  }], [t, handleImagePreview, handleViewPriceHistory, handleEdit, handleDelete, hasPermission, handleAddToInventory, inventoryIds]);

  // Column visibility filtering and defaults
  const allColumnKeys = useMemo(() => columns.map(c => c.key).filter(Boolean), [columns]);
  useEffect(() => {
    if (!visibleColumnKeys || visibleColumnKeys.length === 0) {
      setVisibleColumnKeys(allColumnKeys);
      initializedRef.current = true;
    } else {
      const valid = visibleColumnKeys.filter(k => allColumnKeys.includes(k));
      if (valid.length !== visibleColumnKeys.length) {
        setVisibleColumnKeys(valid);
      }
    }
  }, [allColumnKeys, visibleColumnKeys]);
  const filteredColumns = useMemo(() => columns.filter(c => visibleColumnKeys.includes(c.key)), [columns, visibleColumnKeys]);
  const initializedRef = useRef(false);

  /* useSavedView removed to favor localStorage persistence */

  const columnsPopoverContent = useMemo(() => {
    return <div style={{
      maxWidth: 240
    }}>
      {columns.map(col => <div key={col.key} style={{
        marginBottom: 8
      }}>
        <Checkbox checked={visibleColumnKeys.includes(col.key)} onChange={e => handleToggleColumn(col.key, e.target.checked)}>
          {typeof col.title === 'string' ? col.title : col.key || 'Column'}
        </Checkbox>
      </div>)}
      <Divider style={{
        margin: '8px 0'
      }} />
      <Space>
        <Button size="small" onClick={() => handleSelectAll(allColumnKeys)}>{t("auto.select_all")}</Button>
        <Button size="small" onClick={() => handleResetColumns(allColumnKeys)}>{t("auto.reset")}</Button>
      </Space>
    </div>;
  }, [columns, visibleColumnKeys, allColumnKeys, handleToggleColumn, handleResetColumns, handleSelectAll]);

  // Price history table columns
  const historyColumns = useMemo(() => [{
    title: t("auto.date"),
    dataIndex: 'created_at',
    key: 'created_at',
    render: date => new Date(date).toLocaleString()
  }, {
    title: t("auto.cost"),
    dataIndex: 'cost',
    key: 'cost',
    render: cost => `$${(parseFloat(cost) || 0).toFixed(2)}`
  }], []);

  // Calculate statistics
  const totalMaterials = pagination.total || 0;
  const totalValue = Array.isArray(materials) ? materials.reduce((sum, material) => sum + (parseFloat(material.current_cost) || 0), 0) : 0;
  const avgCost = Array.isArray(materials) && materials.length > 0 ? totalValue / materials.length : 0;
  return <div>
    {/* Header */}
    <div style={{
      marginBottom: '24px'
    }}>
      <Title level={2}>{t('materials.title')}</Title>
      <Text type="secondary">
        {t('materials.pageDescription')}
      </Text>
    </div>

    {/* Statistics */}
    <Row gutter={[16, 16]} style={{
      marginBottom: '24px'
    }}>
      <Col xs={24} sm={8}>
        <Card>
          <Statistic title={t('dashboard.totalMaterials')} value={totalMaterials} prefix={<DatabaseOutlined />} />
        </Card>
      </Col>
      <Col xs={24} sm={8}>
        <Card>
          <Statistic title={t('materials.totalValue')} value={totalValue} precision={2} prefix="$" />
        </Card>
      </Col>
      <Col xs={24} sm={8}>
        <Card>
          <Statistic title={t('materials.averageCost')} value={avgCost} precision={2} prefix="$" />
        </Card>
      </Col>
    </Row>

    {/* Search and Filter Section */}
    <Card style={{
      marginBottom: '16px'
    }}>
      <Row gutter={[16, 16]} align="middle">
        <Col xs={24} md={12}>
          <Input.Search placeholder={t('materials.searchPlaceholder')} value={searchText} onChange={e => setSearchText(e.target.value)} onSearch={handleSearch} style={{
            width: '100%'
          }} allowClear enterButton={<SearchOutlined />} />
        </Col>
        <Col xs={24} md={12}>
          <Space style={{
            width: '100%',
            justifyContent: 'flex-end'
          }}>
            <Button icon={<FilterOutlined />} onClick={handleSearchToggle} type={searchVisible ? 'primary' : 'default'}>
              {t('materials.advancedSearch')}
            </Button>
            <Button icon={<ClearOutlined />} onClick={clearFilters} disabled={!searchText && !searchFilters.categoryId && !searchFilters.subcategoryId}>
              {t('table.resetFilters')}
            </Button>
            <Button icon={<ReloadOutlined />} onClick={resetMaterialsFilters}>
              {t('common.refresh')}
            </Button>
          </Space>
        </Col>
      </Row>

      {/* Advanced Search Panel */}
      {searchVisible && <div style={{
        marginTop: '16px',
        padding: '16px',
        backgroundColor: '#fafafa',
        borderRadius: '6px'
      }}>
        <Row gutter={[16, 16]}>
          <Col xs={24} md={8}>
            <div>
              <Text strong>{t('common.category')}</Text>
              <Select placeholder={t("auto.select_category")} value={searchFilters.categoryId} onChange={value => handleFilterChange('categoryId', value)} style={{
                width: '100%',
                marginTop: '8px'
              }} allowClear>
                {categories.map(category => <Option key={category.id} value={category.id}>
                  {category.name}
                </Option>)}
              </Select>
            </div>
          </Col>
          <Col xs={24} md={8}>
            <div>
              <Text strong>{t('common.subcategory')}</Text>
              <Select placeholder={t('common.select')} value={searchFilters.subcategoryId} onChange={value => handleFilterChange('subcategoryId', value)} style={{
                width: '100%',
                marginTop: '8px'
              }} allowClear disabled={!searchFilters.categoryId}>
                {categories.find(cat => cat.id === searchFilters.categoryId)?.subcategories?.map(sub => <Option key={sub.id} value={sub.id}>
                  {sub.name}
                </Option>) || []}
              </Select>
            </div>
          </Col>
          <Col xs={24} md={8}>
            <div>
              <Text strong>{t('materials.costRange')}: ${searchFilters.costRange[0]} - ${searchFilters.costRange[1]}</Text>
              <Slider range min={0} max={1000} value={searchFilters.costRange} onAfterChange={value => handleFilterChange('costRange', value)} style={{
                marginTop: '8px'
              }} tooltip={{
                formatter: value => `$${value}`
              }} />
            </div>
          </Col>
        </Row>
      </div>}
    </Card>

    {/* Action Buttons */}
    <div style={{
      marginBottom: '16px',
      overflowX: 'auto'
    }}>
      <Space wrap>
        {hasPermission('create_materials') && <Button type="primary" icon={<PlusOutlined />} onClick={() => {
          setEditingMaterial(null);
          form.resetFields();
          setModalVisible(true);
        }}>
          {t('materials.addMaterial')}
        </Button>}

        {hasPermission('create_materials') && <Button icon={<UploadOutlined />} onClick={() => setUploadModalVisible(true)}>
          {t('materials.importMaterials')}
        </Button>}

        {hasPermission('delete_materials') && <Popconfirm title={t('materials.deleteAllConfirm')} description={t('messages.unsavedChanges')} onConfirm={handleDeleteAllMaterials} okText={t('common.delete')} cancelText={t('common.cancel')}>
          <Button danger icon={<DeleteOutlined />}>
            {t('materials.deleteAll')}
          </Button>
        </Popconfirm>}

        <Space>
          <span style={{
            fontSize: 12,
            color: 'rgba(0,0,0,0.65)'
          }}>{t('materials.imageSize')}:</span>
          <Select size="middle" value={imgMaxWidth} style={{
            width: 110
          }} onChange={v => {
            setImgMaxWidth(v);
            setImgMaxHeight(v);
          }}>
            <Option value={100}>{t("auto.100_px")}</Option>
            <Option value={120}>{t("auto.120_px")}</Option>
            <Option value={150}>{t("auto.150_px")}</Option>
            <Option value={180}>{t("auto.180_px")}</Option>
          </Select>
          <Button onClick={handleExportExcelWithImages}>{t('common.export')}{t("auto.excel")}</Button>
        </Space>
        <Popover content={columnsPopoverContent} trigger="click" placement="bottomRight" open={columnsMenuOpen} onOpenChange={setColumnsMenuOpen}>
          <Button icon={<SettingOutlined />}>{t('table.columns')}</Button>
        </Popover>
      </Space>
    </div>

    {/* Materials Table */}
    <Table virtual columns={filteredColumns} dataSource={Array.isArray(materials) ? materials : []} rowKey="id" loading={loading} pagination={pagination} onChange={handleTableChange} scroll={{
      x: 800,
      y: 600
    }} />

    {/* Add to Inventory Modal */}
    <Modal title={materialForInventory ? `Add ${materialForInventory.name} to Inventory` : 'Add to Inventory'} open={addInvModalVisible} onCancel={() => {
      setAddInvModalVisible(false);
      addInvForm.resetFields();
      setMaterialForInventory(null);
    }} onOk={handleAddInventorySubmit} okText={t("auto.add_to_inventory")}>
      <Form form={addInvForm} layout="vertical">
        <Form.Item label={t("auto.initial_stock")} name="current_stock" rules={[{
          required: true,
          message: t("auto.enter_initial_stock")
        }]}>
          <InputNumber min={0} style={{
            width: '100%'
          }} />
        </Form.Item>
        <Form.Item label={t("auto.minimum_stock")} name="minimum_stock">
          <InputNumber min={0} style={{
            width: '100%'
          }} />
        </Form.Item>
        <Form.Item label={t("auto.reorder_point")} name="reorder_point">
          <InputNumber min={0} style={{
            width: '100%'
          }} />
        </Form.Item>
        <Form.Item label={t("auto.maximum_stock")} name="maximum_stock">
          <InputNumber min={0} style={{
            width: '100%'
          }} />
        </Form.Item>
        <Form.Item label={t("auto.location")} name="location">
          <Input placeholder={t("auto.e_g_warehouse_a")} />
        </Form.Item>
        <Form.Item label={t("auto.bin_location")} name="bin_location">
          <Input placeholder={t("auto.e_g_rack_3_bin_b")} />
        </Form.Item>
      </Form>
    </Modal>

    {/* Add/Edit Material Modal */}
    <Modal title={editingMaterial ? 'Edit Material' : 'Add New Material'} open={modalVisible} onCancel={() => {
      setModalVisible(false);
      setEditingMaterial(null);
      setUploadedImagePath('');
      form.resetFields();
    }} footer={null} width={800}>
      <Form form={form} layout="vertical" onFinish={handleSubmit} onValuesChange={handleFormValuesChange}>
        <FormSection title={t("auto.basic_information")}>
          <FormField form={form} name="name" label={t("auto.material_name_1")} type="input" rules={materialValidationRules.name} placeholder={t("auto.enter_material_name")} required />

          <FormField form={form} name="brand" label={t("auto.brand")} type="input" rules={materialValidationRules.brand} placeholder={t("auto.enter_brand_optional")} />

          <Row gutter={16}>
            <Col span={12}>
              <FormField form={form} name="category_id" label={t("auto.category")} type="select" rules={materialValidationRules.categoryId} placeholder={t("auto.select_category")} options={categories.map(cat => ({
                value: cat.id,
                label: cat.name
              }))} onChange={value => {
                // Reset subcategory when category changes
                form.setFieldsValue({
                  subcategory_id: undefined
                });
              }} required />
            </Col>

            <Col span={12}>
              <FormField form={form} name="subcategory_id" label={t("auto.sub_category")} type="select" rules={materialValidationRules.subcategoryId} placeholder={t("auto.select_subcategory")} disabled={!categoryId} options={categories.find(cat => cat.id === categoryId)?.subcategories?.map(subcat => ({
                value: subcat.id,
                label: subcat.name
              })) || []} required />
            </Col>
          </Row>

          <FormField form={form} name="material_category" label={t("auto.material_type")} type="select" placeholder={t("auto.select_material_type")} initialValue="PRODUCTION" options={[{
            value: 'PRODUCTION',
            label: t("auto._production_raw_materials")
          }, {
            value: 'CONSUMABLE_TOOL',
            label: t("auto._consumable_tool_bits_blades_k")
          }, {
            value: 'MAINTENANCE',
            label: t("auto._maintenance_spare_parts_repai")
          }, {
            value: 'LUBRICANT',
            label: t("auto._lubricant_oil_grease")
          }, {
            value: 'CLEANING',
            label: t("auto._cleaning_solvents_chemicals")
          }]} tooltip={t("auto.determines_which_gl_account_is")} />

          <FormField form={form} name="description" label={t("auto.description")} type="textarea" rules={materialValidationRules.description} placeholder={t("auto.optional_description")} rows={3} showCount maxLength={500} />
        </FormSection>

        <FormSection title={t("auto.cost_units")}>
          <FormField form={form} name="current_cost" label={t("auto.current_cost")} type="number" rules={materialValidationRules.currentCost} placeholder="0.00" min={0.01} max={999999.99} precision={2} prefix="$" required />

          <Form.Item name="unit_category" label={t("auto.unit_category")} initialValue="COUNT">
            <Select placeholder={t("auto.select_unit_category")} onChange={handleUnitCategoryChange}>
              {Object.entries(UNIT_CATEGORIES).map(([key, category]) => <Option key={key} value={key}>
                {category.name}
              </Option>)}
            </Select>
          </Form.Item>

          {/* Stock Unit — the atomic unit that inventory is tracked in */}
          <Form.Item name="stock_unit" label={t("auto.stock_unit_inventory_tracking")} tooltip={t("auto.the_smallest_unit_your_invento")} required rules={[{
            required: true,
            message: t("auto.stock_unit_is_required")
          }]}>
            <Select placeholder={t("auto.e_g_pcs_g_m")} allowClear showSearch onChange={v => handleUnitChange('stock_unit', v)}>
              {ALL_UNITS.map(unit => <Option key={unit} value={unit}>{unitDisplayName(unit)} ({unit})</Option>)}
            </Select>
          </Form.Item>

          {/* Hidden consumption_unit kept in sync with stock_unit for backward compatibility */}
          <Form.Item name="consumption_unit" hidden><Input /></Form.Item>

          {/* Purchase Unit + Conversion Factor */}
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="purchase_unit" label={t("auto.purchase_unit")} tooltip={t("auto.unit_used_when_buying_from_sup")} required rules={[{
                required: true,
                message: t("auto.purchase_unit_is_required")
              }]}>
                <Select placeholder={t("auto.e_g_kg_bag_box")} allowClear showSearch onChange={v => handleUnitChange('purchase_unit', v)}>
                  {ALL_UNITS.map(unit => <Option key={unit} value={unit}>{unitDisplayName(unit)} ({unit})</Option>)}
                </Select>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="purchase_to_stock" label={t("auto.1_purchase_unit_stock_units")} tooltip={t("auto.how_many_stock_units_in_1_purc")} initialValue={1}>
                <InputNumber style={{
                  width: '100%'
                }} min={0.0001} precision={4} />
              </Form.Item>
            </Col>
          </Row>

          {/* Issue Unit + Conversion Factor */}
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="issue_unit" label={t("auto.issue_unit_warehouse")} tooltip={t("auto.unit_used_when_issuing_from_wa")} required rules={[{
                required: true,
                message: t("auto.issue_unit_is_required")
              }]}>
                <Select placeholder={t("auto.e_g_pcs_bag_box")} allowClear showSearch onChange={v => handleUnitChange('issue_unit', v)}>
                  {ALL_UNITS.map(unit => <Option key={unit} value={unit}>{unitDisplayName(unit)} ({unit})</Option>)}
                </Select>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="issue_to_stock" label={t("auto.1_issue_unit_stock_units")} tooltip={t("auto.how_many_stock_units_in_1_issu")} initialValue={1}>
                <InputNumber style={{
                  width: '100%'
                }} min={0.0001} precision={4} />
              </Form.Item>
            </Col>
          </Row>

          {/* BOM Unit + Conversion Factor */}
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="bom_unit" label={t("auto.bom_unit")} tooltip={t("auto.unit_used_in_bill_of_materials")} required rules={[{
                required: true,
                message: t("auto.bom_unit_is_required")
              }]}>
                <Select placeholder={t("auto.e_g_pcs_g_m")} allowClear showSearch onChange={v => handleUnitChange('bom_unit', v)}>
                  {ALL_UNITS.map(unit => <Option key={unit} value={unit}>{unitDisplayName(unit)} ({unit})</Option>)}
                </Select>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="bom_to_stock" label={t("auto.1_bom_unit_stock_units")} tooltip={t("auto.how_many_stock_units_in_1_bom")} initialValue={1}>
                <InputNumber style={{
                  width: '100%'
                }} min={0.0001} precision={4} />
              </Form.Item>
            </Col>
          </Row>

          {/* Purchase Pack Size */}
          <FormField form={form} name="purchase_pack_size" label={t("auto.purchase_pack_size")} type="number" rules={materialValidationRules.purchasePackSize} placeholder="1" min={0.001} max={999999} precision={3} tooltip={t("auto.how_many_purchase_units_come_i")} />

          {/* Conversion Summary Display */}
          <Form.Item label={t("auto.conversion_summary")} tooltip={t("auto.shows_how_units_convert_throug")}>
            <div style={{
              padding: '10px 14px',
              backgroundColor: '#f0f7ff',
              border: '1px solid #91caff',
              borderRadius: '8px',
              fontSize: '13px',
              lineHeight: '1.8'
            }}>
              {(() => {
                const su = formValues.stock_unit;
                const pu = formValues.purchase_unit;
                const iu = formValues.issue_unit;
                const bu = formValues.bom_unit;
                const pts = Number(formValues.purchase_to_stock || 1);
                const its = Number(formValues.issue_to_stock || 1);
                const bts = Number(formValues.bom_to_stock || 1);
                const ps = Number(formValues.purchase_pack_size || 1);
                if (!su) return '⬆ Select a Stock Unit first to see conversion chains';
                const lines = [];
                if (pu) lines.push(`📦 Purchase: 1 ${unitDisplayName(pu)} = ${pts.toLocaleString()} ${unitDisplayName(su)}${ps > 1 ? ` (pack of ${ps} → ${(pts * ps).toLocaleString()} ${unitDisplayName(su)})` : ''}`);
                if (iu) lines.push(`🏭 Issue: 1 ${unitDisplayName(iu)} = ${its.toLocaleString()} ${unitDisplayName(su)}`);
                if (bu) lines.push(`📋 BOM: 1 ${unitDisplayName(bu)} = ${bts.toLocaleString()} ${unitDisplayName(su)}`);
                if (pu && bu && pts && bts) {
                  const bomPerPurchase = pts / bts;
                  lines.push(`🔄 1 ${unitDisplayName(pu)} = ${bomPerPurchase.toLocaleString()} ${unitDisplayName(bu)}`);
                }
                return lines.length ? lines.map((l, i) => <div key={i}>{l}</div>) : `Stock: ${unitDisplayName(su)}`;
              })()}
            </div>
          </Form.Item>
        </FormSection>

        <FormSection title={t("auto.additional_information")} collapsible>
          <FormField form={form} name="supplier" label={t("auto.supplier")} type="input" rules={materialValidationRules.supplier} placeholder={t("auto.enter_supplier_name")} />

          <Form.Item label={t("auto.material_image")}>
            <Upload beforeUpload={handleImageUpload} showUploadList={false} accept="image/*">
              <Button icon={<UploadOutlined />}>{t("auto.upload_image")}</Button>
            </Upload>
            {uploadedImagePath && <div style={{
              marginTop: 8
            }}>
              <Typography.Text type="success">{t("auto._image_uploaded_successfully")}</Typography.Text>
              <div style={{
                marginTop: 8
              }}>
                <img src={resolveImageUrl(uploadedImagePath)} alt="Uploaded" style={{
                  width: 100,
                  height: 100,
                  objectFit: 'cover',
                  borderRadius: 4,
                  border: '1px solid #d9d9d9'
                }} />
              </div>
            </div>}
          </Form.Item>
        </FormSection>

        <FormSection title={t("auto.additional_information")}>
          <Form.Item name="image_path" style={{
            marginTop: 8
          }}>
            <Input placeholder={t("auto.or_enter_image_url_directly")} disabled={!!uploadedImagePath} />
          </Form.Item>
        </FormSection>

        {/* Advanced: Custom Conversions */}
        <Collapse ghost items={[{
          key: '1',
          label: t("auto.custom_conversions_json"),
          children: <Form.Item name="custom_conversions" tooltip={t("auto.define_custom_unit_conversions")}>
            <TextArea rows={3} placeholder={t("auto._custom_unit_1_5")} />
          </Form.Item>
        }]} />

        <Form.Item style={{
          marginBottom: 0,
          textAlign: 'right'
        }}>
          <Space>
            <Button onClick={() => {
              setModalVisible(false);
              setEditingMaterial(null);
              setUploadedImagePath('');
              form.resetFields();
            }}>{t("auto.cancel")}</Button>
            <Button type="primary" htmlType="submit">
              {editingMaterial ? 'Update' : 'Create'}
            </Button>
          </Space>
        </Form.Item>
      </Form>
    </Modal>

    {/* Excel Import Modal */}
    <Modal title={t("auto.import_materials_excel_images")} open={uploadModalVisible} onCancel={() => setUploadModalVisible(false)} footer={null}>
      <div style={{
        marginBottom: '16px'
      }}>
        <Text>{t("auto.upload_an_excel_file_with_colu")}</Text>
      </div>

      <Upload.Dragger accept=".xlsx,.xls,.csv" beforeUpload={handleExcelImport} showUploadList={false}>
        <p className="ant-upload-drag-icon">
          <UploadOutlined />
        </p>
        <p className="ant-upload-text">{t("auto.click_or_drag_file_to_this_are")}</p>
        <p className="ant-upload-hint">{t("auto.support_for_excel_xlsx_xls_and")}</p>
      </Upload.Dragger>
      <div style={{
        marginTop: 12
      }}>
        <Checkbox checked={autoCreateMissing} onChange={e => setAutoCreateMissing(e.target.checked)}>{t("auto.auto_create_categories_subcate")}</Checkbox>
      </div>
    </Modal>

    {/* Reset & Import Excel (with images) Modal */}
    <Modal title={t("auto.reset_import_materials_excel_w")} open={resetImportModalVisible} onCancel={() => setResetImportModalVisible(false)} footer={null}>
      <div style={{
        marginBottom: 12
      }}>
        <Text type="danger">{t("auto.this_will_delete_all_existing")}</Text>
      </div>

      <Upload.Dragger accept=".xlsx,.xls,.csv" beforeUpload={handleResetImportExcelWithImages} showUploadList={false}>
        <p className="ant-upload-drag-icon">
          <UploadOutlined />
        </p>
        <p className="ant-upload-text">{t("auto.click_or_drag_excel_file_to_re")}</p>
        <p className="ant-upload-hint">{t("auto.supports_embedded_images_in_xl")}</p>
      </Upload.Dragger>
      <div style={{
        marginTop: 12
      }}>
        <Checkbox checked={autoCreateMissingReset} onChange={e => setAutoCreateMissingReset(e.target.checked)}>{t("auto.auto_create_categories_subcate")}</Checkbox>
      </div>
    </Modal>

    {/* Price History Modal */}
    <Modal title={t("auto.price_history")} open={priceHistoryModalVisible} onCancel={() => setPriceHistoryModalVisible(false)} footer={null} width={600}>
      <Table columns={historyColumns} dataSource={selectedMaterialHistory} rowKey="id" pagination={{
        pageSize: 10
      }} size="small" />
    </Modal>

    {/* Image Preview Modal */}
    <Modal title={previewImageTitle} open={imagePreviewVisible} onCancel={() => setImagePreviewVisible(false)} footer={null} width={800} centered>
      <div style={{
        textAlign: 'center'
      }}>
        <img src={previewImageUrl} alt={previewImageTitle} style={{
          maxWidth: '100%',
          maxHeight: '70vh',
          objectFit: 'contain',
          borderRadius: 8
        }} />
      </div>
    </Modal>
  </div>;
};
export default Materials;