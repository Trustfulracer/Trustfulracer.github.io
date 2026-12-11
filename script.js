const CSV_FILENAME = "GT_FLD_2.csv";

let globalData = [];
let selectedTracks = new Set(); // Empty Set = All Tracks shown
let allFrames = [];
let currentFrameIndex = 0;
let showConnectingLines = true;

const tooltip = d3.select("#tooltip");

d3.csv(CSV_FILENAME).then(raw => {
  globalData = raw.map(d => ({
    frame_t: +d.frame_t,
    cell_id: String(d.cell_id).trim(),
    track_id: String(d.track_id).trim(),
    position_x_t: d.position_x_t !== "" ? +d.position_x_t : null,
    position_y_t: d.position_y_t !== "" ? +d.position_y_t : null,
    frame_t_plus_1: (d.frame_t_plus_1 !== "" && d.frame_t_plus_1 !== undefined && !isNaN(+d.frame_t_plus_1))
      ? +d.frame_t_plus_1
      : null,
    target_spot_id: d.target_spot_id ? String(d.target_spot_id).trim() : null,
    position_x_t_plus_1: (d.position_x_t_plus_1 !== "" && d.position_x_t_plus_1 !== undefined && !isNaN(+d.position_x_t_plus_1))
      ? +d.position_x_t_plus_1
      : null,
    position_y_t_plus_1: (d.position_y_t_plus_1 !== "" && d.position_y_t_plus_1 !== undefined && !isNaN(+d.position_y_t_plus_1))
      ? +d.position_y_t_plus_1
      : null,
    FUTURE_STATUS: (d.FUTURE_STATUS || "ok").trim().toLowerCase(),
    DISPLACEMENT: (d.DISPLACEMENT !== "" && d.DISPLACEMENT !== undefined && !isNaN(+d.DISPLACEMENT))
      ? +d.DISPLACEMENT
      : null
  }));

  const allTracks = Array.from(new Set(globalData.map(d => d.track_id)))
    .sort((a, b) => +a - +b);

  const select = d3.select("#track-select");
  allTracks.forEach(t => {
    select.append("option").attr("value", t).text("Track " + t);
  });

  // Sync multi-select dropdown changes
  select.on("change", function() {
    selectedTracks = new Set(Array.from(this.selectedOptions).map(opt => opt.value));
    updateAllCharts();
  });

  // Clear all selected tracks on Reset
  d3.select("#reset-btn").on("click", () => {
    selectedTracks.clear();
    syncDropdownSelection();
    updateAllCharts();
  });

  // Populate sorted frames and configure the slider
allFrames = Array.from(new Set(globalData.map(d => d.frame_t))).sort((a, b) => a - b);
const slider = d3.select("#frame-slider")
  .attr("min", 0)
  .attr("max", Math.max(0, allFrames.length - 1))
  .property("value", 0);

d3.select("#frame-slider-label").text(allFrames[0] ?? 0);

slider.on("input", function() {
  currentFrameIndex = +this.value;
  d3.select("#frame-slider-label").text(allFrames[currentFrameIndex]);
  const isAll = selectedTracks.size === 0;
  const filteredData = isAll
    ? globalData
    : globalData.filter(d => selectedTracks.has(d.track_id));
  renderMultilayerDotPlot(filteredData, getColorScale(allTracks), isAll);
});

  d3.select("#toggle-links").on("change", function() {
    showConnectingLines = this.checked;
    updateAllCharts();
  });

  updateAllCharts();
}).catch(err => {
  console.error("Failed to load CSV:", err);
});

function syncDropdownSelection() {
  d3.select("#track-select").selectAll("option")
    .property("selected", function() {
      return selectedTracks.has(this.value);
    });

  const statusText = selectedTracks.size === 0
    ? "Showing: All Tracks"
    : "Selected: " + selectedTracks.size + " track(s)";
  d3.select("#selection-status").text(statusText);
}

function toggleTrackAndSync(trackId) {
  if (selectedTracks.has(trackId)) {
    selectedTracks.delete(trackId);
  } else {
    selectedTracks.add(trackId);
  }
  syncDropdownSelection();
  updateAllCharts();
}

function getColorScale(allTracks) {
  const palette = [
    ...d3.schemeTableau10,
    ...d3.schemeSet2,
    ...d3.schemePaired
  ];
  return d3.scaleOrdinal(palette).domain(allTracks);
}

function updateAllCharts() {
  const allTracks = Array.from(new Set(globalData.map(d => d.track_id))).sort((a, b) => +a - +b);
  const colorScale = getColorScale(allTracks);

  syncDropdownSelection();
  renderLegend(allTracks, colorScale);

  const isAll = selectedTracks.size === 0;
  const filteredData = isAll
    ? globalData
    : globalData.filter(d => selectedTracks.has(d.track_id));

  renderMultilayerDotPlot(filteredData, colorScale, isAll);
  renderCellCountLineChart(filteredData, allTracks, colorScale, isAll);
  renderDisplacementBoxPlot(filteredData, colorScale, isAll);
}

/* =========================================================
   SIDEBAR: Interactive Multi-Select Track ID Color Legend
   ========================================================= */
function renderLegend(allTracks, colorScale) {
  const legendContainer = d3.select("#track-legend");
  legendContainer.html("");

  const items = legendContainer.selectAll(".legend-item")
    .data(allTracks)
    .enter()
    .append("div")
    .attr("class", d => "legend-item" + (selectedTracks.has(d) ? " active" : ""))
    .on("click", (event, trackId) => toggleTrackAndSync(trackId));

  items.append("span")
    .attr("class", "legend-swatch")
    .style("background-color", d => colorScale(d));

  items.append("span")
    .text(d => "Track " + d + (selectedTracks.has(d) ? " ✓" : ""));
}

/* =========================================================
   CHART 1: Single-Frame Position Plot + Movement Vectors
   ========================================================= */
function renderMultilayerDotPlot(data, colorScale, isAll) {
  const container = d3.select("#chart-1");
  container.html("");

  if (allFrames.length === 0) return;

  const activeFrame = allFrames[currentFrameIndex];
  const frameData = data.filter(d => d.frame_t === activeFrame && d.position_x_t !== null && d.position_y_t !== null);

  const xExtent = d3.extent(globalData, d => d.position_x_t);
  const yExtent = d3.extent(globalData, d => d.position_y_t);

  // Fit cleanly to container width without horizontal scrolling
  const rect = container.node().getBoundingClientRect();
const margin = { top: 15, right: 20, bottom: 38, left: 48 };
const width = Math.max(250, rect.width - margin.left - margin.right);
const height = Math.max(200, rect.height - margin.top - margin.bottom);

  const svg = container.append("svg")
    .attr("width", width + margin.left + margin.right)
    .attr("height", height + margin.top + margin.bottom);

  const plotG = svg.append("g")
    .attr("transform", `translate(${margin.left},${margin.top})`);

  const xMax = Math.max(1200, xExtent[1] || 1200);
  const yMax = Math.max(600, yExtent[1] || 600);

  const xScale = d3.scaleLinear().domain([0, xMax]).range([0, width]);
  const yScale = d3.scaleLinear().domain([0, yMax]).range([height, 0]);

  // Plot background
  plotG.append("rect")
    .attr("width", width)
    .attr("height", height)
    .attr("fill", "#fafafa")
    .attr("stroke", "#ddd");

  // X Axis
  plotG.append("g")
    .attr("transform", `translate(0,${height})`)
    .call(d3.axisBottom(xScale));

  plotG.append("text")
    .attr("x", width / 2)
    .attr("y", height + 36)
    .attr("text-anchor", "middle")
    .style("font-size", "12px")
    .text("Position X T");

  // Y Axis
  plotG.append("g")
    .call(d3.axisLeft(yScale));

  plotG.append("text")
    .attr("transform", "rotate(-90)")
    .attr("x", -height / 2)
    .attr("y", -40)
    .attr("text-anchor", "middle")
    .style("font-size", "12px")
    .text("Position Y T");

  // Frame watermark/title inside plot
  plotG.append("text")
    .attr("x", width - 12)
    .attr("y", 22)
    .attr("text-anchor", "end")
    .style("font-size", "13px")
    .style("font-weight", "600")
    .style("fill", "#64748b")
    .text(`Frame ${activeFrame} (${frameData.length} cells)`);

  // Movement vectors (Frame T -> Frame T+1)
  const linksLayer = plotG.append("g");

  if (showConnectingLines) {
    const links = frameData
      .filter(d => d.position_x_t_plus_1 !== null && d.position_y_t_plus_1 !== null)
      .map(d => ({
        track_id: d.track_id,
        cell_id: d.cell_id,
        fromFrame: d.frame_t,
        toFrame: d.frame_t_plus_1 !== null ? d.frame_t_plus_1 : d.frame_t + 1,
        x1: xScale(d.position_x_t),
        y1: yScale(d.position_y_t),
        x2: xScale(d.position_x_t_plus_1),
        y2: yScale(d.position_y_t_plus_1)
      }));

    linksLayer.selectAll("line.frame-link")
      .data(links)
      .enter()
      .append("line")
      .attr("class", "frame-link")
      .attr("x1", d => d.x1)
      .attr("y1", d => d.y1)
      .attr("x2", d => d.x2)
      .attr("y2", d => d.y2)
      .attr("stroke", d => colorScale(d.track_id))
      .attr("stroke-width", isAll ? 1.5 : 2.2)
      .attr("stroke-opacity", isAll ? 0.55 : 0.9)
      .style("cursor", "pointer")
      .on("mouseover", function(event, d) {
        d3.select(this).attr("stroke-width", 3).attr("stroke-opacity", 1);
        tooltip.style("opacity", 1).html(
          `<strong>Track ID:</strong> ${d.track_id}<br>` +
          `<strong>Cell ID:</strong> ${d.cell_id}<br>` +
          `<strong>Vector:</strong> Frame ${d.fromFrame} &rarr; ${d.toFrame}`
        );
      })
      .on("mousemove", event => {
        tooltip.style("left", (event.pageX + 12) + "px").style("top", (event.pageY - 28) + "px");
      })
      .on("mouseout", function() {
        d3.select(this)
          .attr("stroke-width", isAll ? 1.5 : 2.2)
          .attr("stroke-opacity", isAll ? 0.55 : 0.9);
        tooltip.style("opacity", 0);
      })
      .on("click", (event, d) => toggleTrackAndSync(d.track_id));
  }

  // Cell symbols for current frame
  const dotsLayer = plotG.append("g");

  const getSymbol = status => {
    if (status === "divided") return d3.symbol().type(d3.symbolCircle).size(65)();
    if (status === "no_future") return d3.symbol().type(d3.symbolCross).size(65)();
    return d3.symbol().type(d3.symbolPlus).size(65)();
  };

  dotsLayer.selectAll("path.cell-dot")
    .data(frameData)
    .enter()
    .append("path")
    .attr("class", "cell-dot")
    .attr("d", d => getSymbol(d.FUTURE_STATUS))
    .attr("transform", d => {
      const cx = xScale(d.position_x_t);
      const cy = yScale(d.position_y_t);
      const rot = d.FUTURE_STATUS === "no_future" ? " rotate(45)" : "";
      return `translate(${cx},${cy})${rot}`;
    })
    .attr("fill", d => d.FUTURE_STATUS === "divided" ? "none" : colorScale(d.track_id))
    .attr("stroke", d => colorScale(d.track_id))
    .attr("stroke-width", 1.5)
    .style("cursor", "pointer")
    .on("mouseover", (event, d) => {
      tooltip.style("opacity", 1).html(
        `<strong>Track ID:</strong> ${d.track_id}<br>` +
        `<strong>Cell ID:</strong> ${d.cell_id}<br>` +
        `<strong>Frame:</strong> ${d.frame_t}<br>` +
        `<strong>Pos (X, Y):</strong> (${d.position_x_t.toFixed(1)}, ${d.position_y_t.toFixed(1)})<br>` +
        `<strong>Status:</strong> ${d.FUTURE_STATUS}`
      );
    })
    .on("mousemove", event => {
      tooltip.style("left", (event.pageX + 12) + "px").style("top", (event.pageY - 28) + "px");
    })
    .on("mouseout", () => tooltip.style("opacity", 0))
    .on("click", (event, d) => toggleTrackAndSync(d.track_id));
}
/* =========================================================
   CHART 2: Amount of Cells Line Graph (Zero-filled frames)
   ========================================================= */
function renderCellCountLineChart(data, allTracks, colorScale, isAll) {
  const container = d3.select("#chart-2");
  container.html("");

  const allFrames = Array.from(new Set(globalData.map(d => d.frame_t))).sort((a, b) => a - b);
  const tracksToPlot = isAll ? allTracks : Array.from(selectedTracks).sort((a, b) => +a - +b);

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

  const rect = container.node().getBoundingClientRect();
const margin = { top: 12, right: 20, bottom: 35, left: 45 };
const width = Math.max(250, rect.width - margin.left - margin.right);
const height = Math.max(120, rect.height - margin.top - margin.bottom);

   const svg = container.append("svg")
    .attr("width", width + margin.left + margin.right)
    .attr("height", height + margin.top + margin.bottom)
    .append("g")
    .attr("transform", "translate(" + margin.left + "," + margin.top + ")");

  const xScale = d3.scaleLinear().domain(d3.extent(allFrames)).range([0, width]);
  const yScale = d3.scaleLinear().domain([0, Math.max(4, maxCount + 1)]).range([height, 0]);

  svg.append("g")
    .attr("transform", "translate(0," + height + ")")
    .call(d3.axisBottom(xScale).ticks(Math.min(allFrames.length, Math.floor(width / 45))));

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
    .attr("stroke-width", isAll ? 1.5 : 2.5)
    .attr("opacity", isAll ? 0.75 : 1)
    .attr("d", d => line(d.values))
    .style("cursor", "pointer")
    .on("mouseover", function(event, d) {
      d3.select(this).attr("stroke-width", 3.5).attr("opacity", 1);
      tooltip.style("opacity", 1).html("<strong>Track ID:</strong> " + d.trackId + "<br>Click to toggle selection");
    })
    .on("mousemove", event => {
      tooltip.style("left", (event.pageX + 12) + "px").style("top", (event.pageY - 28) + "px");
    })
    .on("mouseout", function() {
      d3.select(this)
        .attr("stroke-width", isAll ? 1.5 : 2.5)
        .attr("opacity", isAll ? 0.75 : 1);
      tooltip.style("opacity", 0);
    })
    .on("click", (event, d) => toggleTrackAndSync(d.trackId));
}

/* =========================================================
   CHART 3: Displacement Box Plot by Track ID
   ========================================================= */
function renderDisplacementBoxPlot(data, colorScale, isAll) {
  const container = d3.select("#chart-3");
  container.html("");

  const validRows = data.filter(d => d.DISPLACEMENT !== null);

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

  const rect = container.node().getBoundingClientRect();
const margin = { top: 12, right: 20, bottom: 42, left: 45 };
const width = Math.max(250, rect.width - margin.left - margin.right);
const height = Math.max(120, rect.height - margin.top - margin.bottom);

  const svg = container.append("svg")
    .attr("width", width + margin.left + margin.right)
    .attr("height", height + margin.top + margin.bottom)
    .append("g")
    .attr("transform", "translate(" + margin.left + "," + margin.top + ")");

  const xScale = d3.scaleBand()
    .domain(grouped.map(d => d[0]))
    .range([0, width])
    .padding(0.25);

  const yMax = d3.max(validRows, d => d.DISPLACEMENT) || 80;
  const yScale = d3.scaleLinear()
    .domain([0, Math.ceil(yMax / 10) * 10])
    .range([height, 0]);

  // Only show a subset of Track ID labels on the X-axis if there are too many to fit cleanly
  const maxLabels = Math.max(1, Math.floor(width / 22));
  const step = Math.ceil(grouped.length / maxLabels);
  const visibleTicks = grouped
    .map(d => d[0])
    .filter((_, i) => i % step === 0);

  svg.append("g")
    .attr("transform", "translate(0," + height + ")")
    .call(d3.axisBottom(xScale).tickValues(visibleTicks))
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
    .attr("transform", d => "translate(" + (xScale(d[0]) + xScale.bandwidth() / 2) + ",0)")
    .style("cursor", "pointer")
    .on("mouseover", (event, [trackId, stats]) => {
      tooltip.style("opacity", 1).html(
        "<strong>Track ID:</strong> " + trackId + " (n=" + stats.count + ")<br>" +
        "<strong>Max (whisker):</strong> " + stats.max.toFixed(2) + "<br>" +
        "<strong>Q3:</strong> " + stats.q3.toFixed(2) + "<br>" +
        "<strong>Median:</strong> " + stats.median.toFixed(2) + "<br>" +
        "<strong>Q1:</strong> " + stats.q1.toFixed(2) + "<br>" +
        "<strong>Min (whisker):</strong> " + stats.min.toFixed(2)
      );
    })
    .on("mousemove", event => {
      tooltip.style("left", (event.pageX + 12) + "px").style("top", (event.pageY - 28) + "px");
    })
    .on("mouseout", () => tooltip.style("opacity", 0))
    .on("click", (event, [trackId]) => toggleTrackAndSync(trackId));

  groups.append("line")
    .attr("y1", d => yScale(d[1].min))
    .attr("y2", d => yScale(d[1].max))
    .attr("stroke", "#444")
    .attr("stroke-width", 1.2);

  groups.append("line")
    .attr("x1", -boxWidth / 3).attr("x2", boxWidth / 3)
    .attr("y1", d => yScale(d[1].max)).attr("y2", d => yScale(d[1].max))
    .attr("stroke", "#444");

  groups.append("line")
    .attr("x1", -boxWidth / 3).attr("x2", boxWidth / 3)
    .attr("y1", d => yScale(d[1].min)).attr("y2", d => yScale(d[1].min))
    .attr("stroke", "#444");

  groups.append("rect")
    .attr("x", -boxWidth / 2)
    .attr("y", d => yScale(d[1].q3))
    .attr("width", boxWidth)
    .attr("height", d => Math.max(1, yScale(d[1].q1) - yScale(d[1].q3)))
    .attr("fill", d => colorScale(d[0]))
    .attr("fill-opacity", 0.7)
    .attr("stroke", "#222");

  groups.append("line")
    .attr("x1", -boxWidth / 2).attr("x2", boxWidth / 2)
    .attr("y1", d => yScale(d[1].median)).attr("y2", d => yScale(d[1].median))
    .attr("stroke", "#111")
    .attr("stroke-width", 2);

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

window.addEventListener("resize", () => {
  if (globalData.length > 0) updateAllCharts();
});

const videoModal = document.getElementById("video-modal");
const videoIframe = document.getElementById("project-video-iframe");
const originalVideoSrc = videoIframe ? videoIframe.src : "";

document.getElementById("open-video-btn")?.addEventListener("click", () => {
  videoIframe.src = originalVideoSrc;
  videoModal.style.display = "flex";
});

document.getElementById("close-video-btn")?.addEventListener("click", () => {
  videoModal.style.display = "none";
  videoIframe.src = ""; // Stops audio/video playback when closed
});

videoModal?.addEventListener("click", (e) => {
  if (e.target === videoModal) {
    videoModal.style.display = "none";
    videoIframe.src = "";
  }
});

window.addEventListener("resize", () => {
  if (globalData.length > 0) updateAllCharts();
});
