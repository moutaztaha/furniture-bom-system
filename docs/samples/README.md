# Try a material import

Use a disposable test database and the regular Materials import. Avoid Reset & Import, which clears existing materials. The regular import updates existing rows with matching names.

Choose one CSV file at a time. Each contains two fictional materials and omits category names so you do not need to create categories first.

| File | What to check |
| --- | --- |
| [Sheet materials](sheet-materials.csv) | One purchase unit represents one sheet in stock units. |
| [Edge banding](edge-banding.csv) | One roll represents 50 m of maple edging or 25 m of white edging. |
| [Hardware](hardware.csv) | Hinges are priced per piece. One box of handle screws represents 100 pieces. |

After importing all three files into an empty test database, look for six materials whose names start with **Sample**. The files define costs and unit conversions. They do not record stock receipts.
