# Parametric Cabinet Designer API Documentation

## Overview
Complete API documentation for the 5 recommended features: Hardware Management, Edge Banding Optimization, Assembly Instructions Generator, Production Scheduling, and Quality Control Integration.

## Base URL
- Development: `http://localhost:3003`
- Production: `https://your-domain.com`

---

## 1. Hardware Management System

### Categories
- `GET /api/hardware/categories` - List all categories
- `POST /api/hardware/categories` - Create category

### Catalog
- `GET /api/hardware/catalog` - List all hardware items
- `POST /api/hardware/catalog` - Create hardware item

### Inventory
- `GET /api/hardware/inventory` - Get inventory status
- `POST /api/hardware/inventory/:id/adjust` - Adjust inventory

### Cabinet Requirements
- `GET /api/hardware/cabinet-requirements/:templateId` - Get requirements
- `POST /api/hardware/calculate-requirements` - Calculate for cabinet

---

## 2. Edge Banding Optimization

### Materials
- `GET /api/edge-banding/materials` - List materials
- `POST /api/edge-banding/materials` - Create material

### Optimization
- `POST /api/edge-banding/optimize-cutting` - Optimize cutting pattern
- `POST /api/edge-banding/calculate-cabinet` - Calculate for cabinet

---

## 3. Assembly Instructions Generator

### Templates
- `GET /api/assembly-instructions/templates` - List templates
- `POST /api/assembly-instructions/templates` - Create template

### Generation
- `POST /api/assembly-instructions/generate` - Generate instructions
- `GET /api/assembly-instructions/visual-guide/:templateId/:stepNumber` - Get visual guide

---

## 4. Production Scheduling & Workflow

### Jobs
- `GET /api/production/jobs` - List jobs
- `POST /api/production/jobs` - Create job
- `GET /api/production/jobs/:jobId` - Get job status

### Workflow
- `GET /api/production/workflow-stages` - List stages

### Dashboard
- `GET /api/production/dashboard` - Get production dashboard

---

## 5. Quality Control Integration

### Checkpoints
- `GET /api/quality/checkpoints` - List checkpoints

### Inspections
- `POST /api/quality/inspections` - Record inspection

### Defects
- `POST /api/quality/defects` - Report defect

### Reports
- `GET /api/quality/metrics` - Get quality metrics

---

## Response Format

### Success
```json
{
  "success": true,
  "data": { ... },
  "message": "Success"
}
```

### Error
```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Error description"
  }
}
```

## Common Error Codes
- `VALIDATION_ERROR` - Invalid input
- `NOT_FOUND` - Resource not found
- `INSUFFICIENT_STOCK` - Low inventory
- `DATABASE_ERROR` - Database issue

## Testing
All endpoints have been tested with comprehensive test scripts. Run individual test files to verify functionality:
- `node test_hardware.js`
- `node test_edge_banding.js`
- `node test_assembly_instructions.js`
- `node test_production.js`
- `node test_quality_control.js`