// REPLACE THIS with the exact name of your CSV file in your GitHub repo
const CSV_FILENAME = "GT_FLD_2.csv";

// Maximum rows to render at once to keep the webpage fast
const MAX_ROWS = 100;

d3.csv(CSV_FILENAME).then(data => {
  // Convert numeric strings to actual numbers for proper sorting
  const numericCols = [
    "frame_t", "cell_id", "track_id", "PARENT_ID",
    "position_x_t", "position_y_t", "frame_t_plus_1",
    "target_spot_id", "position_x_t_plus_1", "position_y_t_plus_1",
    "DELTA_X", "DELTA_Y", "DISPLACEMENT", "ANGLE_DEG"
  ];

  data.forEach(row => {
    numericCols.forEach(col => {
      if (row[col] !== undefined && row[col] !== "") {
        row[col] = +row[col];
      }
    });
  });

  // Define which columns appear in each of the 3 tables
  const table1Cols = ["frame_t", "cell_id", "track_id", "NODE_TYPE", "cell_lifecycle"];
  const table2Cols = ["cell_id", "position_x_t", "position_y_t", "DELTA_X", "DELTA_Y", "DISPLACEMENT", "ANGLE_DEG"];
  const table3Cols = ["cell_id", "PARENT_ID", "IS_DIVISION", "DAUGHTER_IDS", "CHILD_IDS", "FUTURE_STATUS"];

  // Build the 3 interactive tables
  createInteractiveTable("#table-1", data, table1Cols);
  createInteractiveTable("#table-2", data, table2Cols);
  createInteractiveTable("#table-3", data, table3Cols);

}).catch(error => {
  console.error("Error loading CSV:", error);
  document.body.insertAdjacentHTML("beforeend", `<p style="color:red;">Failed to load ${CSV_FILENAME}. Check the filename and path.</p>`);
});

function createInteractiveTable(containerSelector, rawData, columns) {
  const container = d3.select(containerSelector);
  let filteredData = [...rawData];
  let sortCol = null;
  let sortAsc = true;

  // Add search box
  const controls = container.append("div").attr("class", "controls");
  const searchInput = controls.append("input")
    .attr("type", "text")
    .attr("placeholder", "Filter rows...");
  
  const statusText = controls.append("span").style("font-size", "0.85rem").style("color", "#666");

  // Create scrollable table structure
  const wrapper = container.append("div").attr("class", "table-wrapper");
  const table = wrapper.append("table");
  const thead = table.append("thead");
  const tbody = table.append("tbody");

  // Create clickable headers for sorting
  thead.append("tr")
    .selectAll("th")
    .data(columns)
    .enter()
    .append("th")
    .text(d => d)
    .on("click", function(event, col) {
      if (sortCol === col) {
        sortAsc = !sortAsc;
      } else {
        sortCol = col;
        sortAsc = true;
      }

      // Update header arrows
      thead.selectAll("th").text(d => {
        if (d === sortCol) return `${d} ${sortAsc ? "▲" : "▼"}`;
        return d;
      });

      filteredData.sort((a, b) => {
        if (a[col] < b[col]) return sortAsc ? -1 : 1;
        if (a[col] > b[col]) return sortAsc ? 1 : -1;
        return 0;
      });

      renderRows();
    });

  // Filter listener
  searchInput.on("input", function() {
    const query = this.value.toLowerCase();
    filteredData = rawData.filter(row =>
      columns.some(col => String(row[col]).toLowerCase().includes(query))
    );
    renderRows();
  });

  // Render table rows
  function renderRows() {
    const displayData = filteredData.slice(0, MAX_ROWS);
    statusText.text(`Showing ${displayData.length} of ${filteredData.length} matching rows (click headers to sort)`);

    const rows = tbody.selectAll("tr")
      .data(displayData, (d, i) => d.cell_id + "_" + i);

    rows.exit().remove();

    const rowsEnter = rows.enter().append("tr");
    const allRows = rowsEnter.merge(rows);

    const cells = allRows.selectAll("td")
      .data(row => columns.map(col => row[col]));

    cells.enter()
      .append("td")
      .merge(cells)
      .text(d => d !== undefined && d !== "" ? d : "—");
  }

  // Initial render
  renderRows();
}
