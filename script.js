const statusBanner = document.getElementById("statusBanner");

window.onerror = function (msg, url, line) {
  statusBanner.style.background = "#f8d7da";
  statusBanner.innerHTML = `<strong>JS Error (line ${line}):</strong> ${msg}`;
};

statusBanner.innerHTML = "<code>script.js</code> loaded. Reading <code>GT_FLD_2.csv</code>...";

d3.csv("GT_FLD_2.csv")
  .then(raw => {
    const cols = Object.keys(raw[0] || {});
    statusBanner.style.background = "#d1e7dd";
    statusBanner.innerHTML = `<strong>Success!</strong> Loaded ${raw.length.toLocaleString()} rows. Columns: <code>${cols.join(", ")}</code>`;
  })
  .catch(err => {
    statusBanner.style.background = "#f8d7da";
    statusBanner.innerHTML = `<strong>CSV Error:</strong> ${err.message || err}`;
  });
