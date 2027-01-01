import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useAppContext } from '../context/AppContext';
import { Table, Button, Modal, Form, Input, InputNumber, Select, message, Popconfirm, Space, Upload, Image, Row, Col, Statistic, Card, Typography, Slider, DatePicker, Collapse, Divider, Tag, Tooltip, Drawer, Badge, Switch, Radio, Checkbox, Progress } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, UploadOutlined, DownloadOutlined, EyeOutlined, PrinterOutlined, FileExcelOutlined, FilePdfOutlined, SearchOutlined, FilterOutlined, ReloadOutlined, SettingOutlined, CopyOutlined, ShareAltOutlined, HistoryOutlined } from '@ant-design/icons';
import { bomsAPI, materialsAPI, categoriesAPI } from '../services/api';
import logger from '../utils/logger';
import BOMVersioning from './BOMVersioning';
import ImportValidationModal from './ImportValidationModal';
import BOMOperations from './boms/BOMOperations';
import { useLocalization } from '../context/LocalizationContext';
const loadXLSX = () => import('xlsx');
const loadJSPDF = async () => {
  const mod = await import('jspdf');
  const auto = await import('jspdf-autotable');
  return {
    jsPDF: mod.default || mod,
    autoTable: auto.default || auto.autoTable || auto
  };
};
const {
  Title,
  Text
} = Typography;
const {
  Option
} = Select;
const {
  Panel
} = Collapse;

// Print settings modal extracted to prevent re-render loops
const PrintSettingsModal = ({
  open,
  onCancel,
  settings,
  onSettingsChange
}) => {
  const {
    t
  } = useLocalization();
  return <Modal title={t("auto.print_settings")} open={open} onCancel={onCancel} onOk={() => {
    onCancel();
    // Handle print with settings
  }} width={500}>
    <Form layout="vertical">
      <Row gutter={16}>
        <Col span={12}>
          <Form.Item label={t("auto.paper_size")}>
            <Select value={settings.paperSize} onChange={value => onSettingsChange(prev => ({
              ...prev,
              paperSize: value
            }))}>
              <Option value="A4">{t("auto.a4")}</Option>
              <Option value="Letter">{t("auto.letter")}</Option>
              <Option value="Legal">{t("auto.legal")}</Option>
            </Select>
          </Form.Item>
        </Col>
        <Col span={12}>
          <Form.Item label={t("auto.orientation")}>
            <Select value={settings.orientation} onChange={value => onSettingsChange(prev => ({
              ...prev,
              orientation: value
            }))}>
              <Option value="portrait">{t("auto.portrait")}</Option>
              <Option value="landscape">{t("auto.landscape")}</Option>
            </Select>
          </Form.Item>
        </Col>
      </Row>

      <Form.Item label={t("auto.font_size")}>
        <Select value={settings.fontSize} onChange={value => onSettingsChange(prev => ({
          ...prev,
          fontSize: value
        }))}>
          <Option value="small">{t("auto.small")}</Option>
          <Option value="medium">{t("auto.medium")}</Option>
          <Option value="large">{t("auto.large")}</Option>
        </Select>
      </Form.Item>

      <Form.Item label={t("auto.include_options")}>
        <Space orientation="vertical">
          <Checkbox checked={settings.includeImages} onChange={e => onSettingsChange(prev => ({
            ...prev,
            includeImages: e.target.checked
          }))}>{t("auto.include_images")}</Checkbox>
          <Checkbox checked={settings.includeDescription} onChange={e => onSettingsChange(prev => ({
            ...prev,
            includeDescription: e.target.checked
          }))}>{t("auto.include_description")}</Checkbox>
          <Checkbox checked={settings.includeCost} onChange={e => onSettingsChange(prev => ({
            ...prev,
            includeCost: e.target.checked
          }))}>{t("auto.include_cost_information")}</Checkbox>
          <Checkbox checked={settings.includeSupplier} onChange={e => onSettingsChange(prev => ({
            ...prev,
            includeSupplier: e.target.checked
          }))}>{t("auto.include_supplier_information")}</Checkbox>
          <Checkbox checked={settings.includeNotes} onChange={e => onSettingsChange(prev => ({
            ...prev,
            includeNotes: e.target.checked
          }))}>{t("auto.include_notes")}</Checkbox>
        </Space>
      </Form.Item>

      <Divider />

      <Form.Item label={t("auto.watermark_settings")}>
        <Space orientation="vertical" style={{
          width: '100%'
        }}>
          <Checkbox checked={settings.includeWatermark} onChange={e => onSettingsChange(prev => ({
            ...prev,
            includeWatermark: e.target.checked
          }))}>{t("auto.include_watermark")}</Checkbox>

          {settings.includeWatermark && <>
              <Row gutter={16}>
                <Col span={12}>
                  <Form.Item label={t("auto.watermark_text")} style={{
                  marginBottom: 8
                }}>
                    <Input value={settings.watermarkText} onChange={e => onSettingsChange(prev => ({
                    ...prev,
                    watermarkText: e.target.value
                  }))} placeholder={t("auto.enter_watermark_text")} />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item label={t("auto.position")} style={{
                  marginBottom: 8
                }}>
                    <Select value={settings.watermarkPosition} onChange={value => onSettingsChange(prev => ({
                    ...prev,
                    watermarkPosition: value
                  }))}>
                      <Option value="top-left">{t("auto.top_left")}</Option>
                      <Option value="top-center">{t("auto.top_center")}</Option>
                      <Option value="top-right">{t("auto.top_right")}</Option>
                      <Option value="bottom-left">{t("auto.bottom_left")}</Option>
                      <Option value="bottom-center">{t("auto.bottom_center")}</Option>
                      <Option value="bottom-right">{t("auto.bottom_right")}</Option>
                    </Select>
                  </Form.Item>
                </Col>
              </Row>

              <Row gutter={16}>
                <Col span={12}>
                  <Form.Item label={t("auto.size_1")} style={{
                  marginBottom: 8
                }}>
                    <Select value={settings.watermarkSize} onChange={value => onSettingsChange(prev => ({
                    ...prev,
                    watermarkSize: value
                  }))}>
                      <Option value="small">{t("auto.small")}</Option>
                      <Option value="medium">{t("auto.medium")}</Option>
                      <Option value="large">{t("auto.large")}</Option>
                    </Select>
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item label={`Opacity (${Math.round(settings.watermarkOpacity * 100)}%)`} style={{
                  marginBottom: 8
                }}>
                    <Slider min={0.1} max={1} step={0.1} value={settings.watermarkOpacity} onChange={value => onSettingsChange(prev => ({
                    ...prev,
                    watermarkOpacity: value
                  }))} />
                  </Form.Item>
                </Col>
              </Row>
            </>}
        </Space>
      </Form.Item>
    </Form>
  </Modal>;
};
const BOMs = () => {
  const {
    t
  } = useLocalization();
  const {
    state,
    actions
  } = useAppContext();
  const [boms, setBoms] = useState([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingBom, setEditingBom] = useState(null);
  const [form] = Form.useForm();
  const [selectedRowKeys, setSelectedRowKeys] = useState([]);
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [selectedBom, setSelectedBom] = useState(null);
  const [bomItems, setBomItems] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [allMaterials, setAllMaterials] = useState([]);
  const [materialSearchLoading, setMaterialSearchLoading] = useState(false);
  const materialSearchTimerRef = useRef(null);
  const [materialSearchQuery, setMaterialSearchQuery] = useState('');
  const [categories, setCategories] = useState([]);
  const [searchText, setSearchText] = useState('');
  const [filteredBoms, setFilteredBoms] = useState([]);
  const [printSettingsVisible, setPrintSettingsVisible] = useState(false);
  const [csvExportVisible, setCsvExportVisible] = useState(false);
  const [bulkDeleteVisible, setBulkDeleteVisible] = useState(false);
  const [bulkEditVisible, setBulkEditVisible] = useState(false);
  const [versioningVisible, setVersioningVisible] = useState(false);
  const [selectedBomForVersioning, setSelectedBomForVersioning] = useState(null);
  const [uploadedImagePath, setUploadedImagePath] = useState('');
  const [uploadedDrawingPath, setUploadedDrawingPath] = useState('');
  const [addItemModalVisible, setAddItemModalVisible] = useState(false);
  const [addItemLoading, setAddItemLoading] = useState(false);
  const [addItemForm] = Form.useForm();

  // Validation state
  const [validationModalVisible, setValidationModalVisible] = useState(false);
  const [validationData, setValidationData] = useState(null);
  const [pendingImportFile, setPendingImportFile] = useState(null);

  // Edit Item State
  const [editItemModalVisible, setEditItemModalVisible] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [editItemForm] = Form.useForm();

  // Ref for file input
  const fileInputRef = useRef(null);
  const handlePdfImport = async event => {
    const file = event.target.files[0];
    if (!file) return;

    // Reset input for next time
    if (fileInputRef.current) fileInputRef.current.value = '';
    const formData = new FormData();
    formData.append('file', file);
    setLoading(true);
    try {
      // Step 1: Validate
      const response = await bomsAPI.validateImport(formData);
      setValidationData(response.data);
      setPendingImportFile(file);
      setValidationModalVisible(true);
    } catch (error) {
      console.error('Validation error:', error);
      message.error(error.response?.data?.error || 'Failed to validate PDF');
    } finally {
      setLoading(false);
    }
  };
  const handleConfirmImport = async () => {
    if (!pendingImportFile) return;
    const formData = new FormData();
    formData.append('file', pendingImportFile);
    setLoading(true);
    try {
      const response = await bomsAPI.importPdf(formData);
      message.success(response.data.message || 'BOMs imported successfully');
      setValidationModalVisible(false);
      setValidationData(null);
      setPendingImportFile(null);
      fetchBoms();
    } catch (error) {
      console.error('Import error:', error);
      message.error(error.response?.data?.error || 'Failed to import PDF');
    } finally {
      setLoading(false);
    }
  };
  const handleDeleteItem = item => {
    Modal.confirm({
      title: t("auto.delete_item"),
      content: `Are you sure you want to delete ${item.material_name}?`,
      okText: 'Delete',
      okType: 'danger',
      onOk: async () => {
        try {
          await bomsAPI.deleteItem(selectedBom.id, item.id);
          message.success('Item deleted successfully');
          fetchBomItems(selectedBom.id);
          fetchBoms(); // Update total cost in list
        } catch (error) {
          console.error('Error deleting item:', error);
          message.error('Failed to delete item');
        }
      }
    });
  };
  const handleEditItem = item => {
    setEditingItem(item);
    editItemForm.setFieldsValue({
      material_id: item.material_id,
      // Add material_id
      quantity: item.quantity,
      notes: item.notes
    });
    setEditItemModalVisible(true);
  };
  const handleUpdateItem = async values => {
    try {
      setLoading(true);
      await bomsAPI.updateItem(selectedBom.id, editingItem.id, values);
      message.success('Item updated successfully');
      setEditItemModalVisible(false);
      setEditingItem(null);
      fetchBomItems(selectedBom.id);
      fetchBoms();
    } catch (error) {
      console.error('Error updating item:', error);
      message.error(error.response?.data?.error || 'Failed to update item');
    } finally {
      setLoading(false);
    }
  };

  // Print settings state
  const [printSettings, setPrintSettings] = useState({
    includeImages: true,
    includeDescription: true,
    includeCost: true,
    includeSupplier: true,
    includeNotes: true,
    paperSize: 'A4',
    orientation: 'portrait',
    fontSize: 'medium',
    // Watermark settings
    includeWatermark: true,
    watermarkText: 'CONFIDENTIAL',
    watermarkPosition: 'top-right',
    watermarkOpacity: 0.3,
    watermarkSize: 'medium'
  });

  // CSV export settings state
  const [csvSettings, setCsvSettings] = useState({
    includeSupplier: true,
    includeNotes: true,
    includeCostAnalysis: true,
    delimiter: ',',
    encoding: 'UTF-8',
    dateFormat: 'YYYY-MM-DD'
  });

  // Image cache for optimization
  const [imageCache, setImageCache] = useState(new Map());
  const [watermarkCache, setWatermarkCache] = useState(null);
  const handleBulkEditSelected = async updates => {
    if (selectedRowKeys.length === 0) {
      message.warning('Please select BOMs to edit');
      return;
    }
    setLoading(true);
    try {
      await Promise.all(selectedRowKeys.map(id => bomsAPI.update(id, updates)));
      message.success(`Successfully updated ${selectedRowKeys.length} BOMs`);
      fetchBoms();
      setSelectedRowKeys([]);
      setBulkEditVisible(false);
    } catch (error) {
      console.error('Bulk edit error:', error);
      message.error('Failed to update selected BOMs');
    } finally {
      setLoading(false);
    }
  };
  const handleBulkExportSelected = async () => {
    if (selectedRowKeys.length === 0) {
      message.warning('Please select BOMs to export');
      return;
    }
    try {
      // Use bulk export API endpoint for Excel format
      const response = await bomsAPI.bulkExport(selectedRowKeys, 'json');
      const exportData = response.data;
      const XLSX = await loadXLSX();
      const wb = XLSX.utils.book_new();

      // Create worksheet data
      const wsData = [['ID', 'Model Name', 'Description', 'Category', 'Total Cost', 'Items Count', 'Created Date', 'Updated Date']];
      exportData.boms.forEach(bom => {
        wsData.push([bom.id, bom.name || '', bom.description || '', bom.category || '', `$${(bom.total_cost || 0).toFixed(2)}`, bom.item_count || 0, new Date(bom.created_at).toLocaleDateString(), new Date(bom.updated_at).toLocaleDateString()]);
      });
      const ws = XLSX.utils.aoa_to_sheet(wsData);

      // Set column widths
      ws['!cols'] = [{
        wch: 8
      },
      // ID
      {
        wch: 20
      },
      // Model Name
      {
        wch: 30
      },
      // Description
      {
        wch: 15
      },
      // Category
      {
        wch: 12
      },
      // Total Cost
      {
        wch: 12
      },
      // Items Count
      {
        wch: 15
      },
      // Created Date
      {
        wch: 15
      } // Updated Date
      ];
      XLSX.utils.book_append_sheet(wb, ws, 'Selected BOMs');

      // Generate filename with timestamp
      const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
      const filename = `selected-boms-${timestamp}.xlsx`;
      XLSX.writeFile(wb, filename);
      message.success(`Exported ${selectedRowKeys.length} BOMs to ${filename}`);
    } catch (error) {
      console.error('Bulk export error:', error);
      message.error('Failed to export selected BOMs');
    }
  };

  // Optimized image loading with caching
  const loadImageWithCache = useCallback(async imageUrl => {
    if (imageCache.has(imageUrl)) {
      return imageCache.get(imageUrl);
    }
    return new Promise(resolve => {
      const img = new window.Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        canvas.width = img.width;
        canvas.height = img.height;
        ctx.drawImage(img, 0, 0);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        setImageCache(prev => new Map(prev.set(imageUrl, dataUrl)));
        resolve(dataUrl);
      };
      img.onerror = () => resolve(null);
      img.src = imageUrl;
    });
  }, [imageCache]);

  // Optimized watermark processing
  const createWatermark = useCallback(async () => {
    if (!printSettings.includeWatermark) return null;
    if (watermarkCache) return watermarkCache;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    // Set canvas size based on watermark size setting
    const sizeMultiplier = printSettings.watermarkSize === 'small' ? 0.8 : printSettings.watermarkSize === 'large' ? 1.2 : 1;
    canvas.width = 200 * sizeMultiplier;
    canvas.height = 50 * sizeMultiplier;

    // Set text properties
    ctx.font = `${16 * sizeMultiplier}px Arial`;
    ctx.fillStyle = `rgba(128, 128, 128, ${printSettings.watermarkOpacity})`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Draw watermark text
    ctx.fillText(printSettings.watermarkText, canvas.width / 2, canvas.height / 2);
    const watermarkDataUrl = canvas.toDataURL('image/png');
    setWatermarkCache(watermarkDataUrl);
    return watermarkDataUrl;
  }, [watermarkCache, printSettings.includeWatermark, printSettings.watermarkText, printSettings.watermarkOpacity, printSettings.watermarkSize]);

  // Generate optimized PDF with better performance
  const generateOptimizedPDF = async (bomData, items, includeImages = true) => {
    const {
      jsPDF,
      autoTable
    } = await loadJSPDF();
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    let yPosition = 20;

    // Add watermark
    try {
      const watermarkDataUrl = await createWatermark();
      if (watermarkDataUrl) {
        // Calculate watermark position based on settings
        let xPos, yPos;
        const watermarkWidth = 50;
        const watermarkHeight = 12.5;
        switch (printSettings.watermarkPosition) {
          case 'top-left':
            xPos = 10;
            yPos = 10;
            break;
          case 'top-center':
            xPos = (pageWidth - watermarkWidth) / 2;
            yPos = 10;
            break;
          case 'top-right':
          default:
            xPos = pageWidth - watermarkWidth - 10;
            yPos = 10;
            break;
          case 'bottom-left':
            xPos = 10;
            yPos = pageHeight - watermarkHeight - 10;
            break;
          case 'bottom-center':
            xPos = (pageWidth - watermarkWidth) / 2;
            yPos = pageHeight - watermarkHeight - 10;
            break;
          case 'bottom-right':
            xPos = pageWidth - watermarkWidth - 10;
            yPos = pageHeight - watermarkHeight - 10;
            break;
        }
        pdf.addImage(watermarkDataUrl, 'PNG', xPos, yPos, watermarkWidth, watermarkHeight);
      }
    } catch (error) {
      console.warn('Failed to add watermark:', error);
    }

    // Header
    pdf.setFontSize(20);
    pdf.setFont('helvetica', 'bold');
    pdf.text('Bill of Materials', pageWidth / 2, yPosition, {
      align: 'center'
    });

    // Add model image at top-right
    if (includeImages && bomData?.image_url) {
      try {
        const imgData = await loadImageWithCache(bomData.image_url);
        if (imgData) {
          const imgWidth = 35;
          const imgHeight = 25;
          const imgX = pageWidth - imgWidth - 20;
          const imgY = yPosition - 10; // align near title
          pdf.addImage(imgData, 'PNG', imgX, imgY, imgWidth, imgHeight);
        }
      } catch (e) {
        console.warn('Failed to add BOM image to PDF:', e);
      }
    }
    yPosition += 15;

    // BOM Information
    pdf.setFontSize(12);
    pdf.setFont('helvetica', 'normal');
    const bomInfo = [['Model Name:', bomData.name || 'N/A'], ['Version:', `v${bomData.version_number || '1.0'}`], ['Description:', bomData.description || 'N/A'], ['Total Items:', items.length.toString()], ['Total Cost:', `$${(bomData.total_cost || 0).toFixed(2)}`], ['Created:', new Date(bomData.created_at).toLocaleDateString()]];
    bomInfo.forEach(([label, value]) => {
      pdf.setFont('helvetica', 'bold');
      pdf.text(label, 20, yPosition);
      pdf.setFont('helvetica', 'normal');
      pdf.text(value, 60, yPosition);
      yPosition += 7;
    });
    yPosition += 10;

    // Items table
    const tableColumns = ['Item', 'Quantity', 'Unit', 'Unit Cost', 'Total Cost'];
    const tableRows = [];
    for (const item of items) {
      const displayUnit = item.bom_unit_display || item.material_unit || item.consumption_unit || item.unit || 'pcs';
      const unitCostNum = Number(item.normalized_unit_cost ?? item.unit_cost ?? item.material_cost ?? 0) || 0;
      const totalCostNum = Number(item.line_total ?? Number(item.quantity || 0) * unitCostNum) || 0;
      const row = [item.material_name || 'Unknown Material', item.quantity != null ? String(item.quantity) : '0', displayUnit, `$${unitCostNum.toFixed(2)}`, `$${totalCostNum.toFixed(2)}`];
      tableRows.push(row);
    }

    // Use AutoTable via ESM function
    autoTable(pdf, {
      head: [tableColumns],
      body: tableRows,
      startY: yPosition,
      styles: {
        fontSize: 10,
        cellPadding: 3
      },
      headStyles: {
        fillColor: [66, 139, 202],
        textColor: 255,
        fontStyle: 'bold'
      },
      alternateRowStyles: {
        fillColor: [245, 245, 245]
      },
      margin: {
        left: 20,
        right: 20
      }
    });
    return pdf;
  };

  /* PrintSettingsModal moved outside BOMs component */

  // Excel export functionality
  const exportToExcel = async (bomData, items) => {
    try {
      const XLSX = await loadXLSX();
      const wb = XLSX.utils.book_new();

      // BOM Summary Sheet
      const summaryData = [['BOM Summary'], [''], ['Model Name', bomData.name || 'N/A'], ['Version', `v${bomData.version_number || '1.0'}`], ['Description', bomData.description || 'N/A'], ['Total Items', items.length], ['Total Cost', `$${(bomData.total_cost || 0).toFixed(2)}`], ['Created Date', new Date(bomData.created_at).toLocaleDateString()], ['Updated Date', new Date(bomData.updated_at).toLocaleDateString()]];
      const summaryWs = XLSX.utils.aoa_to_sheet(summaryData);
      XLSX.utils.book_append_sheet(wb, summaryWs, 'Summary');

      // Materials Detail Sheet
      const materialsData = [['Material Name', 'Quantity', 'Unit', 'Unit Cost', 'Total Cost', 'Supplier', 'Category', 'Notes']];
      items.forEach(item => {
        materialsData.push([item.material_name || 'Unknown', item.quantity || 0, item.unit || 'pcs', item.unit_cost || 0, (item.quantity || 0) * (item.unit_cost || 0), item.supplier || 'N/A', item.category || 'N/A', item.notes || '']);
      });
      const materialsWs = XLSX.utils.aoa_to_sheet(materialsData);
      XLSX.utils.book_append_sheet(wb, materialsWs, 'Materials');

      // Cost Analysis Sheet
      const costAnalysisData = [['Cost Analysis'], [''], ['Category', 'Items Count', 'Total Cost', 'Percentage']];
      const categoryStats = items.reduce((acc, item) => {
        const category = item.category || 'Uncategorized';
        const cost = (item.quantity || 0) * (item.unit_cost || 0);
        if (!acc[category]) {
          acc[category] = {
            count: 0,
            cost: 0
          };
        }
        acc[category].count += 1;
        acc[category].cost += cost;
        return acc;
      }, {});
      const totalCost = Object.values(categoryStats).reduce((sum, stat) => sum + stat.cost, 0);
      Object.entries(categoryStats).forEach(([category, stats]) => {
        const percentage = totalCost > 0 ? (stats.cost / totalCost * 100).toFixed(1) : '0.0';
        costAnalysisData.push([category, stats.count, `$${stats.cost.toFixed(2)}`, `${percentage}%`]);
      });
      const costAnalysisWs = XLSX.utils.aoa_to_sheet(costAnalysisData);
      XLSX.utils.book_append_sheet(wb, costAnalysisWs, 'Cost Analysis');

      // Generate filename
      const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
      const filename = `BOM-${bomData.name || 'Unknown'}-${timestamp}.xlsx`;
      XLSX.writeFile(wb, filename);
      message.success(`BOM exported to ${filename}`);
    } catch (error) {
      console.error('Excel export error:', error);
      message.error('Failed to export BOM to Excel');
    }
  };

  // Bulk export functionality
  const handleBulkExport = async (format = 'excel') => {
    if (selectedRowKeys.length === 0) {
      message.warning('Please select BOMs to export');
      return;
    }
    try {
      setLoading(true);
      if (format === 'excel') {
        const XLSX = await loadXLSX();
        const wb = XLSX.utils.book_new();

        // Summary sheet for all selected BOMs
        const summaryData = [['Bulk BOM Export Summary'], ['Export Date', new Date().toLocaleDateString()], ['Total BOMs', selectedRowKeys.length], [''], ['BOM ID', 'Model Name', 'Description', 'Items Count', 'Total Cost', 'Created Date']];
        for (const bomId of selectedRowKeys) {
          const bom = boms.find(b => b.id === bomId);
          if (bom) {
            summaryData.push([bom.id, bom.name || 'N/A', bom.description || 'N/A', bom.item_count || 0, `$${(bom.total_cost || 0).toFixed(2)}`, new Date(bom.created_at).toLocaleDateString()]);
          }
        }
        const summaryWs = XLSX.utils.aoa_to_sheet(summaryData);
        XLSX.utils.book_append_sheet(wb, summaryWs, 'Summary');

        // Individual sheets for each BOM
        for (const bomId of selectedRowKeys) {
          try {
            const bomResponse = await bomsAPI.getById(bomId);
            const itemsResponse = await bomsAPI.getItems(bomId);
            const bomData = bomResponse.data;
            const items = itemsResponse.data;
            const bomSheetData = [['Material Name', 'Quantity', 'Unit', 'Unit Cost', 'Total Cost', 'Supplier', 'Notes']];
            items.forEach(item => {
              bomSheetData.push([item.material_name || 'Unknown', item.quantity || 0, item.unit || 'pcs', item.unit_cost || 0, (item.quantity || 0) * (item.unit_cost || 0), item.supplier || 'N/A', item.notes || '']);
            });
            const bomWs = XLSX.utils.aoa_to_sheet(bomSheetData);
            const sheetName = `BOM-${bomData.name || bomId}`.substring(0, 31); // Excel sheet name limit
            XLSX.utils.book_append_sheet(wb, bomWs, sheetName);
          } catch (error) {
            console.error(`Failed to export BOM ${bomId}:`, error);
          }
        }
        const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
        const filename = `bulk-boms-export-${timestamp}.xlsx`;
        XLSX.writeFile(wb, filename);
        message.success(`Exported ${selectedRowKeys.length} BOMs to ${filename}`);
      }
    } catch (error) {
      console.error('Bulk export error:', error);
      message.error('Failed to export selected BOMs');
    } finally {
      setLoading(false);
    }
  };

  // Define BOM columns with version support
  const bomColumns = [{
    title: t('common.view'),
    dataIndex: 'image_url',
    key: 'image',
    width: 80,
    render: imageUrl => <div style={{
      width: 60,
      height: 60,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center'
    }}>
          {imageUrl ? <Image src={imageUrl} alt="BOM" style={{
        maxWidth: '100%',
        maxHeight: '100%',
        objectFit: 'cover'
      }} fallback="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAMIAAADDCAYAAADQvc6UAAABRWlDQ1BJQ0MgUHJvZmlsZQAAKJFjYGASSSwoyGFhYGDIzSspCnJ3UoiIjFJgf8LAwSDCIMogwMCcmFxc4BgQ4ANUwgCjUcG3awyMIPqyLsis7PPOq3QdDFcvjV3jOD1boQVTPQrgSkktTgbSf4A4LbmgqISBgTEFyFYuLykAsTuAbJEioKOA7DkgdjqEvQHEToKwj4DVhAQ5A9k3gGyB5IxEoBmML4BsnSQk8XQkNtReEOBxcfXxUQg1Mjc0dyHgXNJBSWpFCYh2zi+oLMpMzyhRcASGUqqCZ16yno6CkYGRAQMDKMwhqj/fAIcloxgHQqxAjIHBEugw5sUIsSQpBobtQPdLciLEVJYzMPBHMDBsayhILEqEO4DxG0txmrERhM29nYGBddr//5/DGRjYNRkY/l7////39v///y4Dmn+LgeHANwDrkl1AuO+pmgAAADhlWElmTU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAAqACAAQAAAABAAAAwqADAAQAAAABAAAAwwAAAAD9b/HnAAAHlklEQVR4Ae3dP3Ik1RnG4W+FgYxN" /> : <div style={{
        width: 60,
        height: 60,
        backgroundColor: '#f5f5f5',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        border: '1px dashed #d9d9d9'
      }}>
              <Text type="secondary" style={{
          fontSize: 12
        }}>{t('common.noData')}</Text>
            </div>}
        </div>
  }, {
    title: t('boms.bomName'),
    dataIndex: 'name',
    key: 'name',
    sorter: (a, b) => (a.name || '').localeCompare(b.name || ''),
    render: (text, record) => <Space orientation="vertical" size={0}>
          <Text strong>{text || t('common.unknown')}</Text>
          <Badge count={`v${record.version_number || '1.0'}`} style={{
        backgroundColor: '#52c41a'
      }} />
        </Space>
  }, {
    title: t('common.description'),
    dataIndex: 'description',
    key: 'description',
    ellipsis: true,
    render: text => <Tooltip title={text}>
          <Text>{text || t('common.noData')}</Text>
        </Tooltip>
  }, {
    title: t('boms.version'),
    dataIndex: 'version_number',
    key: 'version',
    width: 100,
    sorter: (a, b) => (a.version_number || 1) - (b.version_number || 1),
    render: version => {
      return <Tag color="blue">{t("auto.v")}{version || '1.0'}</Tag>;
    }
  }, {
    title: t('boms.itemsCount'),
    dataIndex: 'item_count',
    key: 'item_count',
    width: 120,
    sorter: (a, b) => (a.item_count || 0) - (b.item_count || 0),
    render: count => <Badge count={count || 0} style={{
      backgroundColor: '#1890ff'
    }} />
  }, {
    title: t('boms.totalCost'),
    dataIndex: 'total_cost',
    key: 'total_cost',
    width: 120,
    sorter: (a, b) => (a.total_cost || 0) - (b.total_cost || 0),
    render: cost => <Text strong style={{
      color: '#52c41a'
    }}>
          ${(cost || 0).toFixed(2)}
        </Text>
  }, {
    title: t('common.createdAt'),
    dataIndex: 'created_at',
    key: 'created_at',
    width: 120,
    sorter: (a, b) => new Date(a.created_at) - new Date(b.created_at),
    render: date => new Date(date).toLocaleDateString()
  }, {
    title: t('common.actions'),
    key: 'actions',
    width: 200,
    render: (_, record) => <Space>
          <Tooltip title={t('common.view')}>
            <Button type="text" icon={<EyeOutlined />} onClick={() => handleViewBom(record)} />
          </Tooltip>
          <Tooltip title={t('boms.editBOM')}>
            <Button type="text" icon={<EditOutlined />} onClick={() => handleEditBom(record)} />
          </Tooltip>
          <Tooltip title={t('boms.versionHistory')}>
            <Button type="text" icon={<HistoryOutlined />} onClick={() => handleVersionHistory(record)} />
          </Tooltip>
          <Tooltip title={`${t('common.export')} PDF`}>
            <Button type="text" icon={<FilePdfOutlined />} onClick={() => handleExportPDF(record)} />
          </Tooltip>
          <Popconfirm title={t('boms.deleteConfirm')} onConfirm={() => handleDeleteBom(record.id)} okText={t('common.yes')} cancelText={t('common.no')}>
            <Tooltip title={t('boms.deleteBOM')}>
              <Button type="text" danger icon={<DeleteOutlined />} />
            </Tooltip>
          </Popconfirm>
        </Space>
  }];

  // Fetch BOMs from API
  const fetchBoms = async () => {
    setLoading(true);
    try {
      const response = await bomsAPI.getAll();
      setBoms(response.data.data);
      setFilteredBoms(response.data.data);
    } catch (error) {
      console.error('❌ Error fetching BOMs:', error);
      console.error('❌ Error details:', error.response?.data || error.message);
      message.error('Failed to fetch BOMs');
    } finally {
      setLoading(false);
    }
  };

  const fetchBomItems = async bomId => {
    try {
      const response = await bomsAPI.getItems(bomId);
      setBomItems(Array.isArray(response.data) ? response.data : []);
    } catch (error) {
      console.error('Error fetching BOM items:', error);
      message.error('Failed to refresh BOM items');
    }
  };

  // Fetch materials and categories
  const fetchMaterials = async () => {
    try {
      const response = await materialsAPI.getAll({
        page: 1,
        pageSize: 1000,
        sortField: 'name',
        sortOrder: 'ascend'
      });
      const materialsData = response.data?.data || response.data || [];
      const list = Array.isArray(materialsData) ? materialsData : [];
      setMaterials(list);
      setAllMaterials(list);
    } catch (error) {
      console.error('Error fetching materials:', error);
      message.error('Failed to load materials');
      setMaterials([]);
      setAllMaterials([]);
    }
  };
  const fetchCategories = async () => {
    try {
      const response = await categoriesAPI.getCategories();
      setCategories(response.data);
    } catch (error) {
      console.error('Error fetching categories:', error);
    }
  };

  // Debounced server-side material search for dropdown
  const highlightMatch = (text, query) => {
    if (!text) return '';
    if (!query) return text;
    const lowerText = text.toLowerCase();
    const lowerQuery = query.toLowerCase();
    const idx = lowerText.indexOf(lowerQuery);
    if (idx === -1) return text;
    const before = text.slice(0, idx);
    const match = text.slice(idx, idx + query.length);
    const after = text.slice(idx + query.length);
    return <span>
        {before}<mark>{match}</mark>{after}
      </span>;
  };
  const handleMaterialSearch = value => {
    if (materialSearchTimerRef.current) {
      clearTimeout(materialSearchTimerRef.current);
    }
    const query = (value || '').trim();
    if (!query) {
      setMaterialSearchQuery('');
      // Reset to full list when search cleared
      setMaterials(allMaterials);
      setMaterialSearchLoading(false);
      return;
    }
    setMaterialSearchQuery(query);
    setMaterialSearchLoading(true);
    materialSearchTimerRef.current = setTimeout(async () => {
      try {
        const res = await materialsAPI.search({
          q: query,
          limit: 20
        });
        const data = res.data?.data || res.data || [];
        setMaterials(Array.isArray(data) ? data : []);
      } catch (e) {
        console.error('Error searching materials:', e);
      } finally {
        setMaterialSearchLoading(false);
      }
    }, 300);
  };

  // Handle BOM operations
  const handleViewBom = async bom => {
    setSelectedBom(bom);
    setDrawerVisible(true);
    try {
      // Fetch full BOM details with processed items (normalized costs and conversions)
      const response = await bomsAPI.getById(bom.id);
      const bomData = response.data;
      setSelectedBom(bomData);
      setBomItems(Array.isArray(bomData.items) ? bomData.items : []);
    } catch (error) {
      console.error('Error fetching BOM details:', error);
      message.error('Failed to fetch BOM details');

      // Fallback to legacy items endpoint if needed
      try {
        const legacy = await bomsAPI.getItems(bom.id);
        setBomItems(legacy.data);
      } catch (e) {
        console.error('Error fetching BOM items (fallback):', e);
      }
    }
  };
  const handleEditBom = bom => {
    setEditingBom(bom);
    form.setFieldsValue(bom);
    setUploadedImagePath(bom.image_url || '');
    setUploadedDrawingPath(bom.technical_drawing_url || '');
    setModalVisible(true);
  };
  const handleDeleteBom = async id => {
    try {
      await bomsAPI.delete(id);
      message.success('BOM deleted successfully');
      fetchBoms();
    } catch (error) {
      console.error('Error deleting BOM:', error);
      message.error('Failed to delete BOM');
    }
  };
  const handleVersionHistory = bom => {
    setSelectedBomForVersioning(bom);
    setVersioningVisible(true);
  };
  const handleExportPDF = async bom => {
    try {
      // Use processed BOM details with normalized costs and unit displays
      const response = await bomsAPI.getById(bom.id);
      const bomData = response.data;
      const items = Array.isArray(bomData.items) ? bomData.items : [];
      const pdf = await generateOptimizedPDF(bomData, items, printSettings.includeImages);
      pdf.save(`BOM-${bomData.name || bom.name || 'Unknown'}.pdf`);
      message.success('PDF exported successfully');
    } catch (error) {
      console.error('Error exporting PDF:', error);
      message.error('Failed to export PDF');
    }
  };

  // Handle form submission
  const handleSubmit = async values => {
    try {
      const payload = {
        ...values,
        image_url: uploadedImagePath || values.image_url || null,
        technical_drawing_url: uploadedDrawingPath || values.technical_drawing_url || null
      };
      if (editingBom) {
        await bomsAPI.update(editingBom.id, payload);
        message.success('BOM updated successfully');
      } else {
        await bomsAPI.create(payload);
        message.success('BOM created successfully');
      }
      setModalVisible(false);
      setEditingBom(null);
      setUploadedImagePath('');
      setUploadedDrawingPath('');
      form.resetFields();
      fetchBoms();
    } catch (error) {
      console.error('Error saving BOM:', error);
      message.error('Failed to save BOM');
    }
  };

  // Handle image upload for BOM modal
  const handleImageUpload = async file => {
    const formData = new FormData();
    formData.append('image', file);
    try {
      const response = await fetch('/api/upload/image', {
        method: 'POST',
        body: formData
      });
      if (!response.ok) {
        throw new Error('Upload failed');
      }
      const result = await response.json();
      setUploadedImagePath(result.imagePath);
      message.success('Image uploaded successfully');
      return false; // Prevent default upload behavior
    } catch (error) {
      console.error('Upload error:', error);
      message.error('Failed to upload image');
      return false;
    }
  };

  // Handle technical drawing upload for BOM modal
  const handleDrawingUpload = async file => {
    const formData = new FormData();
    formData.append('image', file);
    try {
      const response = await fetch('/api/upload/image', {
        method: 'POST',
        body: formData
      });
      if (!response.ok) {
        throw new Error('Upload failed');
      }
      const result = await response.json();
      setUploadedDrawingPath(result.imagePath);
      message.success('Technical drawing uploaded successfully');
      return false; // Prevent default upload behavior
    } catch (error) {
      console.error('Upload error:', error);
      message.error('Failed to upload technical drawing');
      return false;
    }
  };

  // Add item to selected BOM
  const handleAddItemSubmit = async values => {
    if (!selectedBom) {
      message.error('No BOM selected');
      return;
    }
    setAddItemLoading(true);
    try {
      await bomsAPI.addItem(selectedBom.id, {
        material_id: values.material_id,
        quantity: values.quantity,
        notes: values.notes || ''
      });
      message.success('Item added successfully');
      const [itemsResponse, bomResponse] = await Promise.all([bomsAPI.getItems(selectedBom.id), bomsAPI.getById(selectedBom.id)]);
      setBomItems(itemsResponse.data);
      setSelectedBom(bomResponse.data);
      setAddItemModalVisible(false);
      addItemForm.resetFields();
    } catch (error) {
      console.error('Error adding item:', error);
      message.error(error.response?.data?.error || 'Failed to add item');
    } finally {
      setAddItemLoading(false);
    }
  };

  // Handle search
  const handleSearch = value => {
    setSearchText(value);
    if (!value) {
      setFilteredBoms(boms);
    } else {
      const filtered = boms.filter(bom => (bom.name || '').toLowerCase().includes(value.toLowerCase()) || (bom.description || '').toLowerCase().includes(value.toLowerCase()));
      setFilteredBoms(filtered);
    }
  };

  // Row selection
  const rowSelection = {
    selectedRowKeys,
    onChange: setSelectedRowKeys,
    onSelectAll: (selected, selectedRows, changeRows) => {
      logger.user('Select all toggled', 'BOMs table', {
        selected,
        selectedRowsCount: selectedRows.length,
        changeRowsCount: changeRows.length
      });
    }
  };

  // Initialize component
  useEffect(() => {
    fetchBoms();
    fetchMaterials();
    fetchCategories();
  }, []);
  return <div style={{
    padding: '24px'
  }}>
      <Card>
        <Row justify="space-between" align="middle" style={{
        marginBottom: 16
      }}>
          <Col>
            <Title level={2}>{t("auto.bill_of_materials")}</Title>
          </Col>
          <Col>
            <Space>
              <input type="file" ref={fileInputRef} style={{
              display: 'none'
            }} accept=".pdf" onChange={handlePdfImport} />
              <Button icon={<FilePdfOutlined />} onClick={() => fileInputRef.current?.click()}>
                {t('common.import') || 'Import'} PDF
              </Button>
              <Button type="primary" icon={<PlusOutlined />} onClick={() => {
              setEditingBom(null);
              form.resetFields();
              setModalVisible(true);
            }}>{t("auto.create_bom")}</Button>
              <Button icon={<FileExcelOutlined />} onClick={() => handleBulkExport('excel')} disabled={selectedRowKeys.length === 0}>{t("auto.export_selected")}</Button>
              <Button icon={<SettingOutlined />} onClick={() => setPrintSettingsVisible(true)}>{t("auto.print_settings")}</Button>
            </Space>
          </Col>
        </Row>

        <Row style={{
        marginBottom: 16
      }}>
          <Col span={24}>
            <Input.Search placeholder={t("auto.search_boms_by_name_or_descrip")} allowClear enterButton={<SearchOutlined />} size="large" onSearch={handleSearch} onChange={e => handleSearch(e.target.value)} style={{
            maxWidth: 400
          }} />
          </Col>
        </Row>

        {selectedRowKeys.length > 0 && <Row style={{
        marginBottom: 16
      }}>
            <Col span={24}>
              <Space>
                <Text>{t("auto.selected")}{selectedRowKeys.length}{t("auto.items")}</Text>
                <Button size="small" onClick={() => setBulkEditVisible(true)}>{t("auto.bulk_edit")}</Button>
                <Button size="small" onClick={() => setBulkDeleteVisible(true)} danger>{t("auto.bulk_delete")}</Button>
                <Button size="small" onClick={() => setSelectedRowKeys([])}>{t("auto.clear_selection")}</Button>
              </Space>
            </Col>
          </Row>}

        <Table columns={bomColumns} dataSource={Array.isArray(filteredBoms) ? filteredBoms : []} rowKey="id" loading={loading} rowSelection={rowSelection} pagination={{
        total: filteredBoms.length,
        pageSize: 10,
        showSizeChanger: true,
        showQuickJumper: true,
        showTotal: (total, range) => `${range[0]}-${range[1]} of ${total} items`
      }} scroll={{
        x: 1200
      }} />
      </Card>

      {/* BOM Details Full-Screen Modal */}
      <Modal title={<div style={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingRight: 32
    }}>
            <Space>
              <Text strong>{t("auto.bom_details")}</Text>
              {selectedBom && <Badge count={`v${selectedBom.version_number || '1.0'}`} style={{
          backgroundColor: '#52c41a'
        }} />}
            </Space>
            <Space>
              <Button icon={<FilePdfOutlined />} onClick={() => selectedBom && handleExportPDF(selectedBom)}>{t("auto.export_pdf")}</Button>
              <Button icon={<FileExcelOutlined />} onClick={() => selectedBom && exportToExcel(selectedBom, bomItems)}>{t("auto.export_excel")}</Button>
              <Button icon={<HistoryOutlined />} onClick={() => selectedBom && handleVersionHistory(selectedBom)}>{t("auto.version_history")}</Button>
              <Button type="primary" icon={<PlusOutlined />} onClick={() => setAddItemModalVisible(true)} disabled={!selectedBom}>{t("auto.add_item")}</Button>
            </Space>
          </div>} open={drawerVisible} onCancel={() => setDrawerVisible(false)} footer={null} width="100vw" style={{
      top: 0,
      paddingBottom: 0
    }} styles={{
      body: {
        height: 'calc(100vh - 55px)',
        overflowY: 'auto',
        padding: '24px'
      }
    }}>
        {selectedBom && <div>
            <Row gutter={16} style={{
          marginBottom: 24
        }}>
              <Col span={12}>
                <Statistic title={t("auto.model_name")} value={selectedBom.name || 'Unnamed BOM'} />
              </Col>
              <Col span={12}>
                <Statistic title={t("auto.total_cost")} value={selectedBom.total_cost || 0} precision={2} prefix="$" />
              </Col>
            </Row>

            <Row gutter={16} style={{
          marginBottom: 24
        }}>
              <Col span={24}>
                <Text strong>{t("auto.description_1")}</Text>
                <Text>{selectedBom.description || 'No description available'}</Text>
              </Col>
            </Row>

            <Divider />

            <Title level={4}>{t("auto.materials_list")}</Title>
            <Table dataSource={bomItems} rowKey="id" pagination={false} size="small" scroll={{
          x: 1200,
          y: 'calc(100vh - 350px)'
        }} columns={[{
          title: t("auto.material"),
          dataIndex: 'material_name',
          key: 'material_name',
          width: 200,
          fixed: 'left'
        }, {
          title: t("auto.bom_qty"),
          dataIndex: 'quantity',
          key: 'quantity',
          width: 100,
          render: (qty, record) => <div>
                      <div>{qty}</div>
                      <small style={{
              color: '#666'
            }}>
                        {record.bom_unit_display || record.material_unit || 'pcs'}
                      </small>
                    </div>
        }, {
          title: t("auto.purchase_info"),
          key: 'purchase_info',
          width: 150,
          render: (_, record) => {
            if (record.purchase_calculation) {
              const calc = record.purchase_calculation;
              return <div>
                          <div style={{
                  fontWeight: 'bold'
                }}>
                            {calc.packagesNeeded} {calc.purchaseUnit}
                          </div>
                          <small style={{
                  color: '#666'
                }}>
                            ({calc.totalPurchaseQuantity}{t("auto.total_2")}</small>
                        </div>;
            }
            return <span style={{
              color: '#999'
            }}>{t("auto.n_a")}</span>;
          }
        }, {
          title: t("auto.conversion_ratio"),
          key: 'conversion_ratio',
          width: 150,
          render: (_, record) => {
            if (record.purchase_pack_size && record.purchase_unit_display && record.bom_unit_display) {
              return <div style={{
                fontSize: '12px'
              }}>
                          <div>1 {record.purchase_unit_display} =</div>
                          <div style={{
                  fontWeight: 'bold'
                }}>
                            {record.purchase_pack_size} {record.bom_unit_display}
                          </div>
                        </div>;
            }
            return <span style={{
              color: '#999'
            }}>{t("auto.same_unit")}</span>;
          }
        }, {
          title: t("auto.unit_cost"),
          dataIndex: 'normalized_unit_cost',
          key: 'unit_cost',
          width: 100,
          render: (cost, record) => `$${(cost || record.unit_cost || 0).toFixed(3)}`
        }, {
          title: t("auto.total_cost"),
          key: 'total_cost',
          width: 100,
          render: (_, record) => `$${(record.line_total || (record.quantity || 0) * (record.normalized_unit_cost || record.unit_cost || 0)).toFixed(2)}`
        }, {
          title: t("auto.actions"),
          key: 'actions',
          width: 120,
          fixed: 'right',
          render: (_, record) => <Space>
                      <Button type="text" icon={<EditOutlined />} onClick={() => handleEditItem(record)} />
                      <Button type="text" danger icon={<DeleteOutlined />} onClick={() => handleDeleteItem(record)} />
                    </Space>
        }]} />

            {/* Operations (Non-Material Costs) */}
            <BOMOperations bomId={selectedBom.id} />
          </div>}
      </Modal>

      {/* Create/Edit BOM Modal */}
      <Modal title={editingBom ? 'Edit BOM' : 'Create New BOM'} open={modalVisible} onCancel={() => {
      setModalVisible(false);
      setEditingBom(null);
      setUploadedImagePath('');
      setUploadedDrawingPath('');
      form.resetFields();
    }} footer={null} width={600}>
        <Form form={form} layout="vertical" onFinish={handleSubmit}>
          <Form.Item name="name" label={t("auto.model_name")} rules={[{
          required: true,
          message: t("auto.please_enter_model_name")
        }]}>
            <Input placeholder={t("auto.enter_model_name")} />
          </Form.Item>

          <Form.Item name="description" label={t("auto.description")}>
            <Input.TextArea rows={3} placeholder={t("auto.enter_description_optional")} />
          </Form.Item>

          <Form.Item label={t("auto.model_image")}>
            <Upload name="image" listType="picture-card" className="avatar-uploader" showUploadList={false} beforeUpload={handleImageUpload}>
              {uploadedImagePath ? <img src={uploadedImagePath} alt="bom" style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover'
            }} /> : <div>
                  <UploadOutlined />
                  <div style={{
                marginTop: 8
              }}>{t("auto.upload")}</div>
                </div>}
            </Upload>
          </Form.Item>

          <Form.Item label={t("auto.technical_drawing")}>
            <Upload name="image" listType="picture-card" className="avatar-uploader" showUploadList={false} beforeUpload={handleDrawingUpload}>
              {uploadedDrawingPath ? <img src={uploadedDrawingPath} alt="technical-drawing" style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover'
            }} /> : <div>
                  <UploadOutlined />
                  <div style={{
                marginTop: 8
              }}>{t("auto.upload")}</div>
                </div>}
            </Upload>
          </Form.Item>

          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit">
                {editingBom ? 'Update BOM' : 'Create BOM'}
              </Button>
              <Button onClick={() => {
              setModalVisible(false);
              setEditingBom(null);
              setUploadedImagePath('');
              setUploadedDrawingPath('');
              form.resetFields();
            }}>{t("auto.cancel")}</Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      {/* Validation Modal */}
      <ImportValidationModal visible={validationModalVisible} onCancel={() => {
      setValidationModalVisible(false);
      setPendingImportFile(null);
    }} onConfirm={handleConfirmImport} validationData={validationData} loading={loading} />

      {/* Edit Item Modal */}
      <Modal title={`Edit ${editingItem?.material_name || 'Item'}`} open={editItemModalVisible} onCancel={() => {
      setEditItemModalVisible(false);
      setEditingItem(null);
    }} onOk={() => editItemForm.submit()} confirmLoading={loading}>
        <Form form={editItemForm} layout="vertical" onFinish={handleUpdateItem}>
          <Form.Item name="material_id" label={t("auto.material")} rules={[{
          required: true,
          message: t("auto.please_select_a_material")
        }]}>
            <Select placeholder={t("auto.select_a_material")} showSearch filterOption={false} onSearch={handleMaterialSearch} loading={materialSearchLoading} onBlur={() => {
            setMaterials(allMaterials);
            setMaterialSearchQuery('');
          }}>
              {Array.isArray(materials) && materials.map(m => <Option key={m.id} value={m.id} title={`${m.name || ''} ${m.category_name || ''} ${m.subcategory_name || ''} ${m.description || ''}`.trim()}>
                  <div style={{
                display: 'flex',
                flexDirection: 'column'
              }}>
                    <span>{highlightMatch(m.name || '', materialSearchQuery)}</span>
                    <span style={{
                  color: '#888',
                  fontSize: 12
                }}>
                      {highlightMatch(`${m.category_name || ''}${m.subcategory_name ? ` › ${m.subcategory_name}` : ''}`, materialSearchQuery)}
                    </span>
                  </div>
                </Option>)}
            </Select>
          </Form.Item>

          <Form.Item name="quantity" label={`Quantity (${editingItem?.bom_unit_display || 'Units'})`} rules={[{
          required: true,
          message: t("auto.please_enter_quantity")
        }]}>
            <Input type="number" step="0.0001" min="0" />
          </Form.Item>
          <Form.Item name="notes" label={t("auto.notes")}>
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>

      {/* Add Item Modal */}
      <Modal title={t("auto.add_material_to_bom")} open={addItemModalVisible} onCancel={() => {
      setAddItemModalVisible(false);
      addItemForm.resetFields();
    }} footer={null} width={500}>
        <Form form={addItemForm} layout="vertical" onFinish={handleAddItemSubmit}>
          <Form.Item name="material_id" label={t("auto.material")} rules={[{
          required: true,
          message: t("auto.please_select_a_material")
        }]}>
            <Select placeholder={t("auto.select_a_material")} showSearch allowClear filterOption={false} onSearch={handleMaterialSearch} loading={materialSearchLoading} onBlur={() => {
            setMaterials(allMaterials);
            setMaterialSearchQuery('');
          }} onOpenChange={open => {
            if (!open) {
              setMaterials(allMaterials);
              setMaterialSearchQuery('');
            }
          }}>
              {Array.isArray(materials) && materials.map(m => <Option key={m.id} value={m.id} title={`${m.name || ''} ${m.category_name || ''} ${m.subcategory_name || ''} ${m.description || ''}`.trim()}>
                  <div style={{
                display: 'flex',
                flexDirection: 'column'
              }}>
                    <span>{highlightMatch(m.name || '', materialSearchQuery)}</span>
                    <span style={{
                  color: '#888',
                  fontSize: 12
                }}>
                      {highlightMatch(`${m.category_name || ''}${m.subcategory_name ? ` › ${m.subcategory_name}` : ''}`, materialSearchQuery)}
                    </span>
                    {m.description ? <span style={{
                  color: '#888',
                  fontSize: 12
                }}>
                        {highlightMatch((m.description || '').slice(0, 120) + ((m.description || '').length > 120 ? '…' : ''), materialSearchQuery)}
                      </span> : null}
                  </div>
                </Option>)}
            </Select>
          </Form.Item>

          <Form.Item name="quantity" label={t("auto.quantity")} rules={[{
          required: true,
          message: t("auto.please_enter_a_quantity")
        }]}>
            <InputNumber style={{
            width: '100%'
          }} min={0.0001} step={0.01} placeholder={t("auto.enter_quantity")} />
          </Form.Item>

          <Form.Item name="notes" label={t("auto.notes")}>
            <Input.TextArea rows={3} placeholder={t("auto.optional_notes")} />
          </Form.Item>

          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit" loading={addItemLoading}>{t("auto.add_item")}</Button>
              <Button onClick={() => {
              setAddItemModalVisible(false);
              addItemForm.resetFields();
            }}>{t("auto.cancel")}</Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      {/* Print Settings Modal */}
      <PrintSettingsModal open={printSettingsVisible} onCancel={() => setPrintSettingsVisible(false)} settings={printSettings} onSettingsChange={setPrintSettings} />

      {/* CSV Export Settings Modal */}
      <Modal title={t("auto.csv_export_settings")} open={csvExportVisible} onCancel={() => setCsvExportVisible(false)} onOk={() => {
      setCsvExportVisible(false);
      // Handle CSV export with settings
    }} width={500}>
        <Form layout="vertical">
          <Form.Item label={t("auto.include_options")}>
            <Space orientation="vertical">
              <Checkbox checked={csvSettings.includeSupplier} onChange={e => setCsvSettings(prev => ({
              ...prev,
              includeSupplier: e.target.checked
            }))}>{t("auto.include_supplier_information")}</Checkbox>
              <Checkbox checked={csvSettings.includeNotes} onChange={e => setCsvSettings(prev => ({
              ...prev,
              includeNotes: e.target.checked
            }))}>{t("auto.include_notes")}</Checkbox>
              <Checkbox checked={csvSettings.includeCostAnalysis} onChange={e => setCsvSettings(prev => ({
              ...prev,
              includeCostAnalysis: e.target.checked
            }))}>{t("auto.include_cost_analysis")}</Checkbox>
            </Space>
          </Form.Item>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item label={t("auto.delimiter")}>
                <Select value={csvSettings.delimiter} onChange={value => setCsvSettings(prev => ({
                ...prev,
                delimiter: value
              }))}>
                  <Option value=",">{t("auto.comma")}</Option>
                  <Option value=";">{t("auto.semicolon")}</Option>
                  <Option value="\t">{t("auto.tab")}</Option>
                </Select>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item label={t("auto.encoding")}>
                <Select value={csvSettings.encoding} onChange={value => setCsvSettings(prev => ({
                ...prev,
                encoding: value
              }))}>
                  <Option value="UTF-8">{t("auto.utf_8")}</Option>
                  <Option value="UTF-16">{t("auto.utf_16")}</Option>
                  <Option value="ASCII">{t("auto.ascii")}</Option>
                </Select>
              </Form.Item>
            </Col>
          </Row>

          <Form.Item label={t("auto.date_format")}>
            <Select value={csvSettings.dateFormat} onChange={value => setCsvSettings(prev => ({
            ...prev,
            dateFormat: value
          }))}>
              <Option value="YYYY-MM-DD">{t("auto.yyyy_mm_dd")}</Option>
              <Option value="MM/DD/YYYY">{t("auto.mm_dd_yyyy")}</Option>
              <Option value="DD/MM/YYYY">{t("auto.dd_mm_yyyy")}</Option>
            </Select>
          </Form.Item>
        </Form>
      </Modal>

      {/* Bulk Delete Modal */}
      <Modal title={t("auto.bulk_delete_boms")} open={bulkDeleteVisible} onCancel={() => setBulkDeleteVisible(false)} onOk={async () => {
      try {
        setLoading(true);
        await Promise.all(selectedRowKeys.map(id => bomsAPI.delete(id)));
        message.success(`Successfully deleted ${selectedRowKeys.length} BOMs`);
        fetchBoms();
        setSelectedRowKeys([]);
        setBulkDeleteVisible(false);
      } catch (error) {
        console.error('Bulk delete error:', error);
        message.error('Failed to delete selected BOMs');
      } finally {
        setLoading(false);
      }
    }} okText={t("auto.delete")} okType="danger">
        <p>{t("auto.are_you_sure_you_want_to_delet_1")}{selectedRowKeys.length}{t("auto.selected_boms")}</p>
        <p>{t("auto.this_action_cannot_be_undone")}</p>
      </Modal>

      {/* Bulk Edit Modal */}
      <Modal title={t("auto.bulk_edit_boms")} open={bulkEditVisible} onCancel={() => setBulkEditVisible(false)} footer={null} width={500}>
        <Form layout="vertical" onFinish={values => {
        // Filter out empty values
        const updates = Object.fromEntries(Object.entries(values).filter(([_, value]) => value !== undefined && value !== ''));
        handleBulkEditSelected(updates);
      }}>
          <Form.Item name="description" label={t("auto.description_leave_empty_to_kee")}>
            <Input.TextArea rows={3} placeholder={t("auto.new_description_for_all_select")} />
          </Form.Item>

          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit">{t("auto.update_selected_boms")}</Button>
              <Button onClick={() => setBulkEditVisible(false)}>{t("auto.cancel")}</Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      {/* BOM Versioning Modal */}
      {selectedBomForVersioning && <BOMVersioning visible={versioningVisible} onClose={() => {
      setVersioningVisible(false);
      setSelectedBomForVersioning(null);
    }} bomId={selectedBomForVersioning.id} bomName={selectedBomForVersioning.name} onVersionChange={() => {
      fetchBoms(); // Refresh the BOMs list when version changes
    }} />}
    </div>;
};
export default BOMs;