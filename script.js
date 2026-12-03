const CSV_FILENAME = "GT_FLD_2.csv";

let globalData = [];
let selectedTrack = "ALL";
let maxFramesToShow = 12;

const tooltip = d3.select("#tooltip");

d3.csv(CSV_FILENAME).then(raw => {
  // Parse numeric fields and clean strings
  globalData = raw.map(d => ({
    frame_t: +d.frame_t,
    cell_id: d.cell_id,
    track_id: String(d.track_id).trim(),
    position_x_t: d.position_x_t !== "" ? +d.position_x_t : null,
    position_y_t: d.position_y_t !== "" ? +d.position_y_t : null,
    FUTURE_STATUS: (d.FUTURE_STATUS || "ok").trim().toLowerCase(),
    DISPLACEMENT: (d.DISPLACEMENT !== "" && d.DISPLACEMENT !== undefined && !isNaN(+d.DISPLACEMENT))
      ? +d.DISPLACEMENT
      : null
  }));

  // Populate Track ID dropdown sorted numerically
  const allTracks = Array.from(new Set(globalData.map(d => d.track_id)))
    .sort((a, b) => +a - +b);

  const select = d3.select("#track-select");
  allTracks.forEach(t => {
    select.append("option").attr("value", t).text(`Track ${t}`);
  });

  // Event listeners for controls
  select.on("change", function() {
    selectedTrack = this.value;
    updateAllCharts();
  });

  d3.select("#reset-btn").on("click", () => {
    selectedTrack = "ALL";
    select.property("value", "ALL");
    updateAllCharts();
  });

  d3.select("#frame-limit").on("change", function() {
    maxFramesToShow = this.value === "ALL" ? Infinity : +this.value;
    updateAllCharts();
  });

  updateAllCharts();
}).catch(err => {
  console.error("Failed to load CSV:", err);
});

function selectTrackAndSync(trackId) {
  selectedTrack = (selectedTrack === trackId) ? "ALL" : trackId;
  d3.select("#track-select").property("value", selectedTrack);
  updateAllCharts();
}

function updateAllCharts() {
  const allTracks = Array.from(new Set(globalData.map(d => d.track_id))).sort((a, b) => +a - +b);
  const colorScale = d3.scaleOrdinal(d3.schemeTableau10).domain(allTracks);

  const filteredData = selectedTrack === "ALL"
    ? globalData
    : globalData.filter(d => d.track_id === selectedTrack);

  renderMultilayerDotPlot(filteredData, colorScale);
  renderCellCountLineChart(filteredData, allTracks, colorScale);
  renderDisplacementBoxPlot(filteredData, colorScale);
}

/* =========================================================
   CHART 1: Multilayer Dot Plot (Small Multiples by Frame)
   ========================================================= */
function renderMultilayerDotPlot(data, colorScale) {
  const container = d3.select("#chart-1");
  container.html("");

  const allFrames = Array.from(new Set(globalData.map(d => d.frame_t))).sort((a, b) => a - b);
  const frames = allFrames.slice(0, maxFramesToShow);

  const xExtent = d3.extent(globalData, d => d.position_x_t);
  const yExtent = d3.extent(globalData, d => d.position_y_t);

  const panelW = 110;
  const panelH = 140;
  const margin = { top: 28, right: 15, bottom: 35, left: 45 };
  const totalW = margin.left + frames.length * panelW + margin.right;
  const totalH = margin.top + panelH + margin.bottom;

  const svg = container.append("svg")
    .attr("width", Math.max(totalW, 600))
    .attr("height", totalH);

  // Y scale (inverted like image coordinates or standard bottom-up; matches PDF 0 at bottom, 500+ at top)
  const yScale = d3.scaleLinear()
    .domain([0, Math.max(600, yExtent[1] || 600)])
    .range([panelH, 0]);

  // Y Axis on left
  svg.append("g")
    .attr("transform", `translate(${margin.left}, ${margin.top})`)
    .call(d3.axisLeft(yScale).ticks(4))
    .append("text")
    .attr("transform", "rotate(-90)")
    .attr("x", -panelH / 2)
    .attr("y", -34)
    .attr("fill", "#333")
    .attr("text-anchor", "middle")
    .style("font-size", "11px")
    .text("Position Y T");

  // Symbol generator matching PDF: + for ok, circle for divided, cross (x) for no_future
  const getSymbol = status => {
    if (status === "divided") return d3.symbol().type(d3.symbolCircle).size(42)();
    if (status === "no_future") return d3.symbol().type(d3.symbolCross).size(42)();
    return d3.symbol().type(d3.symbolPlus).size(42)();
  };

  const groupedByFrame = d3.group(data, d => d.frame_t);

  frames.forEach((frame, idx) => {
    const g = svg.append("g")
      .attr("transform", `translate(${margin.left + idx * panelW}, ${margin.top})`);

    const xScale = d3.scaleLinear()
      .domain([0, Math.max(1200, xExtent[1] || 1200)])
      .range([4, panelW - 4]);

    // Panel border & frame header
    g.append("rect")
      .attr("width", panelW)
      .attr("height", panelH)
      .attr("fill", idx % 2 === 0 ? "#fafafa" : "#ffffff")
      .attr("stroke", "#ddd");

    g.append("text")
      .attr("x", panelW / 2)
      .attr("y", -8)
      .attr("text-anchor", "middle")
      .style("font-size", "11px")
      .style("font-weight", "600")
      .text(frame);

    // X axis ticks
    g.append("g")
      .attr("transform", `translate(0, ${panelH})`)
      .call(d3.axisBottom(xScale).tickValues([0, 500, 1000]).tickFormat(d => d === 0 ? "0" : `${d/1000}K`))
      .selectAll("text")
      .style("font-size", "9px");

    const frameRows = groupedByFrame.get(frame) || [];

    g.selectAll("path.cell-dot")
      .data(frameRows)
      .enter()
      .append("path")
      .attr("class", "cell-dot")
      .attr("d", d => getSymbol(d.FUTURE_STATUS))
      .attr("transform", d => {
        const rot = d.FUTURE_STATUS === "no_future" ? " rotate(45)" : "";
        return `translate(${xScale(d.position_x_t)}, ${yScale(d.position_y_t)})${rot}`;
      })
      .attr("fill", d => colorScale(d.track_id))
      .attr("stroke", d => colorScale(d.track_id))
      .attr("stroke-width", 0.8)
      .style("cursor", "pointer")
      .on("mouseover", (event, d) => {
        tooltip.style("opacity", 1).html(`
          <strong>Track ID:</strong> ${d.track_id}<br>
          <strong>Cell ID:</strong> ${d.cell_id}<br>
          <strong>Frame:</strong> ${d.frame_t}<br>
          <strong>Pos (X, Y):</strong> (${d.position_x_t.toFixed(1)}, ${d.position_y_t.toFixed(1)})<br>
          <strong>Status:</strong> ${d.FUTURE_STATUS}
        `);
      })
      .on("mousemove", event => {
        tooltip.style("left", (event.pageX + 12) + "px").style("top", (event.pageY - 28) + "px");
      })
      .on("mouseout", () => tooltip.style("opacity", 0))
      .on("click", (event, d) => selectTrackAndSync(d.track_id));
  });
}

/* =========================================================
   CHART 2: Amount of Cells Line Graph (Zero-filled frames)
   ========================================================= */
function renderCellCountLineChart(data, allTracks, colorScale) {
  const container = d3.select("#chart-2");
  container.html("");

  const allFrames = Array.from(new Set(globalData.map(d => d.frame_t))).sort((a, b) => a - b);
  const tracksToPlot = selectedTrack === "ALL" ? allTracks.slice(0, 35) : [selectedTrack];

  // Count distinct cell_ids per track and frame, zero-filling missing frames
  const countsMap = d3.rollup(
    data,
    v => new Set(v.map(d => d.cell_id)).size,
    d => d.track_id,
    d => d.frame_t
  );

  const series = tracksToPlot.map(trackId => ({
    trackId,
    values: allFrames.map(f => ({
      frame: f,
      count: countsMap.get(trackId)?.get(f) || 0
    }))
  }));

  const maxCount = d3.max(series, s => d3.max(s.values, v => v.count)) || 3;

  const margin = { top: 20, right: 30, bottom: 40, left: 50 };
  const width = Math.max(900, allFrames.length * 14) - margin.left - margin.right;
  const height = 240 - margin.top - margin.bottom;

  const svg = container.append("svg")
    .attr("width", width + margin.left + margin.right)
    .attr("height", height + margin.top + margin.bottom)
    .append("g")
    .attr("transform", `translate(${margin.left}, ${margin.top})`);

  const xScale = d3.scaleLinear()
    .domain(d3.extent(allFrames))
    .range([0, width]);

  const yScale = d3.scaleLinear()
    .domain([0, Math.max(4, maxCount + 1)])
    .range([height, 0]);

  svg.append("g")
    .attr("transform", `translate(0, ${height})`)
    .call(d3.axisBottom(xScale).ticks(Math.min(allFrames.length, 30)));

  svg.append("g")
    .call(d3.axisLeft(yScale).ticks(Math.max(4, maxCount + 1)).tickFormat(d3.format("d")));

  svg.append("text")
    .attr("x", width / 2)
    .attr("y", height + 34)
    .attr("text-anchor", "middle")
    .style("font-size", "11px")
    .text("Frame T");

  svg.append("text")
    .attr("transform", "rotate(-90)")
    .attr("x", -height / 2)
    .attr("y", -36)
    .attr("text-anchor", "middle")
    .style("font-size", "11px")
    .text("Count of Cell Id (Zero-Filled)");

  const line = d3.line()
    .x(d => xScale(d.frame))
    .y(d => yScale(d.count));

  svg.selectAll(".track-line")
    .data(series)
    .enter()
    .append("path")
    .attr("class", "track-line")
    .attr("fill", "none")
    .attr("stroke", d => colorScale(d.trackId))
    .attr("stroke-width", selectedTrack === "ALL" ? 1.5 : 2.5)
    .attr("opacity", selectedTrack === "ALL" ? 0.75 : 1)
    .attr("d", d => line(d.values))
    .style("cursor", "pointer")
    .on("mouseover", function(event, d) {
      d3.select(this).attr("stroke-width", 3.5).attr("opacity", 1);
      tooltip.style("opacity", 1).html(`<strong>Track ID:</strong> ${d.trackId}<br>Click to isolate track`);
    })
    .on("mousemove", event => {
      tooltip.style("left", (event.pageX + 12) + "px").style("top", (event.pageY - 28) + "px");
    })
    .on("mouseout", function() {
      d3.select(this).attr("stroke-width", selectedTrack === "ALL" ? 1.5 : 2.5);
      tooltip.style("opacity", 0);
    })
    .on("click", (event, d) => selectTrackAndSync(d.trackId));
}

/* =========================================================
   CHART 3: Displacement Box Plot by Track ID
   ========================================================= */
function renderDisplacementBoxPlot(data, colorScale) {
  const container = d3.select("#chart-3");
  container.html("");
   // Filter out null displacements
  const validRows = data.filter(d => d.DISPLACEMENT !== null);

  // Group by track_id and compute quartile stats
  const grouped = d3.rollups(
    validRows,
    v => {
      const sorted = v.map(d => d.DISPLACEMENT).sort(d3.ascending);
      const q1 = d3.quantile(sorted, 0.25);
      const median = d3.quantile(sorted, 0.5);
      const q3 = d3.quantile(sorted, 0.75);
      const iqr = q3 - q1;
      const min = Math.max(d3.min(sorted), q1 - 1.5 * iqr);
      const max = Math.min(d3.max(sorted), q3 + 1.5 * iqr);
      const outliers = sorted.filter(val => val < min || val > max);
      return { q1, median, q3, min, max, outliers, count: sorted.length };
    },
    d => d.track_id
  ).sort((a, b) => +a[0] - +b[0]);

  const margin = { top: 20, right: 30, bottom: 50, left: 50 };
  const bandStep = selectedTrack === "ALL" ? 28 : 80;
  const width = Math.max(850, grouped.length * bandStep) - margin.left - margin.right;
  const height = 260 - margin.top - margin.bottom;

  const svg = container.append("svg")
    .attr("width", width + margin.left + margin.right)
    .attr("height", height + margin.top + margin.bottom)
    .append("g")
    .attr("transform", `translate(${margin.left}, ${margin.top})`);

  const xScale = d3.scaleBand()
    .domain(grouped.map(d => d[0]))
    .range([0, width])
    .padding(0.35);

  const yMax = d3.max(validRows, d => d.DISPLACEMENT) || 80;
  const yScale = d3.scaleLinear()
    .domain([0, Math.ceil(yMax / 10) * 10])
    .range([height, 0]);

  svg.append("g")
    .attr("transform", `translate(0, ${height})`)
    .call(d3.axisBottom(xScale))
    .selectAll("text")
    .attr("transform", "rotate(-45)")
    .style("text-anchor", "end")
    .style("font-size", "10px");

  svg.append("g").call(d3.axisLeft(yScale));

  svg.append("text")
    .attr("x", width / 2)
    .attr("y", height + 44)
    .attr("text-anchor", "middle")
    .style("font-size", "11px")
    .text("Track Id");

  svg.append("text")
    .attr("transform", "rotate(-90)")
    .attr("x", -height / 2)
    .attr("y", -36)
    .attr("text-anchor", "middle")
    .style("font-size", "11px")
    .text("Displacement");

  const boxWidth = Math.min(22, xScale.bandwidth());

  const groups = svg.selectAll(".box-group")
    .data(grouped)
    .enter()
    .append("g")
    .attr("class", "box-group")
    .attr("transform", d => `translate(${xScale(d[0]) + xScale.bandwidth() / 2}, 0)`)
    .style("cursor", "pointer")
    .on("mouseover", (event, [trackId, stats]) => {
      tooltip.style("opacity", 1).html(`
        <strong>Track ID:</strong> ${trackId} (n=${stats.count})<br>
        <strong>Max (whisker):</strong> ${stats.max.toFixed(2)}<br>
        <strong>Q3:</strong> ${stats.q3.toFixed(2)}<br>
        <strong>Median:</strong> ${stats.median.toFixed(2)}<br>
        <strong>Q1:</strong> ${stats.q1.toFixed(2)}<br>
        <strong>Min (whisker):</strong> ${stats.min.toFixed(2)}
      `);
    })
    .on("mousemove", event => {
      tooltip.style("left", (event.pageX + 12) + "px").style("top", (event.pageY - 28) + "px");
    })
    .on("mouseout", () => tooltip.style("opacity", 0))
    .on("click", (event, [trackId]) => selectTrackAndSync(trackId));

  // Vertical whisker line
  groups.append("line")
    .attr("y1", d => yScale(d[1].min))
    .attr("y2", d => yScale(d[1].max))
    .attr("stroke", "#444")
    .attr("stroke-width", 1.2);

  // Top and bottom whisker caps
  groups.append("line")
    .attr("x1", -boxWidth / 3).attr("x2", boxWidth / 3)
    .attr("y1", d => yScale(d[1].max)).attr("y2", d => yScale(d[1].max))
    .attr("stroke", "#444");

  groups.append("line")
    .attr("x1", -boxWidth / 3).attr("x2", boxWidth / 3)
    .attr("y1", d => yScale(d[1].min)).attr("y2", d => yScale(d[1].min))
    .attr("stroke", "#444");

  // IQR Box
  groups.append("rect")
    .attr("x", -boxWidth / 2)
    .attr("y", d => yScale(d[1].q3))
    .attr("width", boxWidth)
    .attr("height", d => Math.max(1, yScale(d[1].q1) - yScale(d[1].q3)))
    .attr("fill", d => colorScale(d[0]))
    .attr("fill-opacity", 0.7)
    .attr("stroke", "#222");

  // Median line
  groups.append("line")
    .attr("x1", -boxWidth / 2).attr("x2", boxWidth / 2)
    .attr("y1", d => yScale(d[1].median)).attr("y2", d => yScale(d[1].median))
    .attr("stroke", "#111")
    .attr("stroke-width", 2);

  // Outliers
  groups.each(function([trackId, stats]) {
    d3.select(this).selectAll("circle.outlier")
      .data(stats.outliers)
      .enter()
      .append("circle")
      .attr("class", "outlier")
      .attr("cy", val => yScale(val))
      .attr("r", 2)
      .attr("fill", "#666")
      .attr("opacity", 0.7);
  });
}
