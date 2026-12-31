/**
 * Guillotine-bin packer (rectangular nesting)
 * Simple & fast for panels
 */

class GuillotineBin {
  constructor(sheetWidth, sheetHeight, kerf = 3) {
    this.w = sheetWidth;
    this.h = sheetHeight;
    this.kerf = kerf;
    this.root = { x: 0, y: 0, w: sheetWidth, h: sheetHeight, used: false };
    this.usedArea = 0;
  }

  insert(rectW, rectH, partId) {
    const node = this._findNode(this.root, rectW + this.kerf, rectH + this.kerf);
    if (node) {
      const remnant = this._splitNode(node, rectW + this.kerf, rectH + this.kerf);
      this.usedArea += rectW * rectH;
      return { x: node.x, y: node.y, rot: 0, partId };
    }
    return null;
  }

  reset(sheetWidth, sheetHeight) {
    this.w = sheetWidth;
    this.h = sheetHeight;
    this.root = { x: 0, y: 0, w: sheetWidth, h: sheetHeight, used: false };
    this.usedArea = 0;
  }

  _findNode(root, w, h) {
    if (root.used) {
      return this._findNode(root.right, w, h) || this._findNode(root.down, w, h);
    } else if (w <= root.w && h <= root.h) {
      return root;
    }
    return null;
  }

  _splitNode(node, w, h) {
    node.used = true;
    node.down = { x: node.x, y: node.y + h, w: node.w, h: node.h - h, used: false };
    node.right = { x: node.x + w, y: node.y, w: node.w - w, h: h, used: false };
    return node;
  }
}

module.exports = { GuillotineBin };