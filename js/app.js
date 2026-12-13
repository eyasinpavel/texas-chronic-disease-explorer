// Texas Chronic Disease Explorer
// GISC 6363 final project — ArcGIS Maps SDK for JavaScript 4.31 (ES modules)
//
// Data
//   * CDC PLACES: County Data (GIS Friendly Format), dataset i46a-9kgh, requested live
//     from the CDC Socrata API (or from data/places_tx.json if a local snapshot is saved).
//   * Texas county boundaries (U.S. Census Bureau cartographic boundaries, via the
//     plotly/datasets GitHub mirror), stored in data/tx_counties.geojson.
// The two are joined in the browser on the 5-digit county FIPS code and turned into a
// client-side FeatureLayer.

import esriConfig from "@arcgis/core/config.js";
import Map from "@arcgis/core/Map.js";
import MapView from "@arcgis/core/views/MapView.js";
import FeatureLayer from "@arcgis/core/layers/FeatureLayer.js";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer.js";
import Graphic from "@arcgis/core/Graphic.js";
import Polygon from "@arcgis/core/geometry/Polygon.js";
import Point from "@arcgis/core/geometry/Point.js";
import * as geometryEngine from "@arcgis/core/geometry/geometryEngine.js";
import * as reactiveUtils from "@arcgis/core/core/reactiveUtils.js";
import ClassBreaksRenderer from "@arcgis/core/renderers/ClassBreaksRenderer.js";
import FeatureEffect from "@arcgis/core/layers/support/FeatureEffect.js";
import * as relationshipRendererCreator from "@arcgis/core/smartMapping/renderers/relationship.js";
import histogram from "@arcgis/core/smartMapping/statistics/histogram.js";

// Widgets
import Legend from "@arcgis/core/widgets/Legend.js";
import Expand from "@arcgis/core/widgets/Expand.js";
import Home from "@arcgis/core/widgets/Home.js";
import BasemapToggle from "@arcgis/core/widgets/BasemapToggle.js";
import Search from "@arcgis/core/widgets/Search.js";
import FeatureTable from "@arcgis/core/widgets/FeatureTable.js";
import TableTemplate from "@arcgis/core/widgets/FeatureTable/support/TableTemplate.js";
import Swipe from "@arcgis/core/widgets/Swipe.js";
import HistogramRangeSlider from "@arcgis/core/widgets/HistogramRangeSlider.js";
import Sketch from "@arcgis/core/widgets/Sketch.js";

import { MEASURES, CATEGORIES, fieldName, ciFieldName, measureByKey } from "./measures.js";

// Lets the offline test harness point the SDK at a local copy of its assets.
if (window.ARCGIS_ASSETS_PATH) esriConfig.assetsPath = window.ARCGIS_ASSETS_PATH;

const CDC_URL =
  "https://data.cdc.gov/resource/i46a-9kgh.json?stateabbr=TX&$limit=1000";
const LOCAL_SNAPSHOT = "data/places_tx.json";

const COLORS_A = ["#fef0d9", "#fdcc8a", "#fc8d59", "#e34a33", "#b30000"];
const COLORS_B = ["#f1eef6", "#bdc9e1", "#74a9cf", "#2b8cbe", "#045a8d"];

// Application state
const state = {
  measureA: "obesity",
  measureB: "lpa",
  type: "c", // "c" crude, "a" age-adjusted
  mode: "single", // "single" | "compare" | "relationship"
  rows: [], // plain attribute objects for every county (used for ranks and state averages)
  filterRange: null,
  lastRegion: null
};

const $ = (id) => document.getElementById(id);
const fmt1 = (v) => (v == null || isNaN(v) ? "–" : v.toFixed(1));
const fmtInt = (v) => (v == null || isNaN(v) ? "–" : Math.round(v).toLocaleString("en-US"));

// ---------------------------------------------------------------------------
// 1. Data loading and join
// ---------------------------------------------------------------------------

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} returned ${res.status}`);
  return res.json();
}

async function loadPlaces() {
  // Prefer a local snapshot so the app keeps working if the CDC API changes.
  try {
    const local = await fetchJson(LOCAL_SNAPSHOT);
    if (Array.isArray(local) && local.length) return { rows: local, source: "local snapshot" };
  } catch (e) {
    /* no snapshot saved; fall through to the live API */
  }
  const live = await fetchJson(CDC_URL);
  return { rows: live, source: "CDC PLACES API (live)" };
}

function buildFields() {
  const fields = [
    { name: "ObjectID", type: "oid", alias: "ObjectID" },
    { name: "GEOID", type: "string", alias: "County FIPS" },
    { name: "NAME", type: "string", alias: "County" },
    { name: "POP", type: "double", alias: "Total population" },
    { name: "POP18", type: "double", alias: "Adults 18+" },
    { name: "AREA_SQMI", type: "double", alias: "Land area (sq mi)" }
  ];
  for (const m of MEASURES) {
    for (const t of ["c", "a"]) {
      const suffix = t === "c" ? "crude %" : "age-adj. %";
      fields.push({ name: fieldName(m.key, t), type: "double", alias: `${m.label} (${suffix})` });
      fields.push({ name: ciFieldName(m.key, t), type: "string", alias: `${m.label} 95% CI` });
    }
  }
  return fields;
}

function joinData(geojson, placesRows) {
  const byFips = new globalThis.Map(placesRows.map((r) => [String(r.countyfips).padStart(5, "0"), r]));
  const graphics = [];
  const rows = [];
  let missing = 0;

  geojson.features.forEach((f, i) => {
    const p = byFips.get(f.properties.GEOID);
    if (!p) missing++;
    const attr = {
      ObjectID: i + 1,
      GEOID: f.properties.GEOID,
      NAME: f.properties.NAME,
      POP: p ? Number(p.totalpopulation) : null,
      POP18: p ? Number(p.totalpop18plus) : null,
      AREA_SQMI: f.properties.AREA_SQMI
    };
    for (const m of MEASURES) {
      const c = p ? parseFloat(p[`${m.key}_crudeprev`]) : NaN;
      const a = p ? parseFloat(p[`${m.key}_adjprev`]) : NaN;
      attr[fieldName(m.key, "c")] = isNaN(c) ? null : c;
      attr[fieldName(m.key, "a")] = isNaN(a) ? null : a;
      attr[ciFieldName(m.key, "c")] = p?.[`${m.key}_crude95ci`] ?? null;
      attr[ciFieldName(m.key, "a")] = p?.[`${m.key}_adj95ci`] ?? null;
    }
    rows.push(attr);

    // GeoJSON Polygon/MultiPolygon -> Esri Polygon rings
    const g = f.geometry;
    const rings = g.type === "Polygon" ? g.coordinates : g.coordinates.flat();
    graphics.push(
      new Graphic({
        geometry: new Polygon({ rings, spatialReference: { wkid: 4326 } }),
        attributes: attr
      })
    );
  });

  return { graphics, rows, missing };
}

// ---------------------------------------------------------------------------
// 2. Statistics helpers
// ---------------------------------------------------------------------------

function values(field) {
  return state.rows.map((r) => r[field]).filter((v) => v != null && !isNaN(v));
}

// Population-weighted mean of a prevalence field across a set of counties (adults 18+).
function weightedMean(rows, field) {
  let num = 0,
    den = 0;
  for (const r of rows) {
    if (r[field] == null || !r.POP18) continue;
    num += r[field] * r.POP18;
    den += r.POP18;
  }
  return den ? num / den : null;
}

function rankOf(row, field) {
  const v = row[field];
  if (v == null) return null;
  return values(field).filter((x) => x > v).length + 1; // 1 = highest prevalence
}

function quantileBreaks(field, n = 5) {
  const v = values(field).sort((a, b) => a - b);
  const breaks = [];
  for (let i = 1; i < n; i++) breaks.push(v[Math.floor((i * v.length) / n)]);
  return { min: v[0], max: v[v.length - 1], breaks: [...new Set(breaks)] };
}

// ---------------------------------------------------------------------------
// 3. Renderers and popup
// ---------------------------------------------------------------------------

function choropleth(field, colors, title) {
  const { min, max, breaks } = quantileBreaks(field, colors.length);
  const edges = [min, ...breaks, max];
  const infos = [];
  for (let i = 0; i < edges.length - 1; i++) {
    infos.push({
      minValue: edges[i],
      maxValue: edges[i + 1],
      label: `${fmt1(edges[i])} – ${fmt1(edges[i + 1])}%`,
      symbol: {
        type: "simple-fill",
        color: colors[Math.min(i, colors.length - 1)],
        outline: { color: [255, 255, 255, 0.6], width: 0.4 }
      }
    });
  }
  return new ClassBreaksRenderer({
    field,
    legendOptions: { title },
    defaultSymbol: { type: "simple-fill", color: [200, 200, 200, 0.6], outline: { color: "white", width: 0.4 } },
    defaultLabel: "No estimate",
    classBreakInfos: infos
  });
}

function measureTitle(key) {
  return `${measureByKey(key).label} (${state.type === "c" ? "crude" : "age-adjusted"} %, adults)`;
}

function popupContent({ graphic }) {
  const a = graphic.attributes;
  const row = state.rows.find((r) => r.ObjectID === a.ObjectID) || a;
  const lines = [state.measureA, state.measureB].map((key) => {
    const f = fieldName(key, state.type);
    const ci = row[ciFieldName(key, state.type)];
    const st = weightedMean(state.rows, f);
    const rk = rankOf(row, f);
    const diff = row[f] != null && st != null ? row[f] - st : null;
    const arrow = diff == null ? "" : diff > 0 ? "▲" : "▼";
    return `<tr>
      <th>${measureByKey(key).label}</th>
      <td><b>${fmt1(row[f])}%</b> <span class="ci">${ci ? ci.trim() : ""}</span></td>
      <td>${arrow} ${diff == null ? "–" : Math.abs(diff).toFixed(1)} pts vs. Texas (${fmt1(st)}%)</td>
      <td>Rank ${rk ?? "–"} of ${values(f).length}</td></tr>`;
  });
  const div = document.createElement("div");
  div.className = "popup";
  div.innerHTML = `
    <p>${fmtInt(row.POP)} residents, ${fmtInt(row.POP18)} adults · ${fmtInt(row.AREA_SQMI)} sq mi ·
       ${row.POP && row.AREA_SQMI ? fmt1(row.POP / row.AREA_SQMI) : "–"} people/sq mi</p>
    <table>${lines.join("")}</table>
    <p class="note">Rank 1 = highest prevalence in Texas. CDC PLACES model-based estimates; 95% CI in parentheses.</p>`;
  return div;
}

// ---------------------------------------------------------------------------
// 4. Build the app
// ---------------------------------------------------------------------------

async function init() {
  setStatus("Loading county boundaries and CDC PLACES estimates…");

  let geojson, places;
  try {
    [geojson, places] = await Promise.all([fetchJson("data/tx_counties.geojson"), loadPlaces()]);
  } catch (err) {
    setStatus(
      `Could not load data (${err.message}). If the CDC API is unavailable, save ${CDC_URL} as ${LOCAL_SNAPSHOT}.`,
      true
    );
    throw err;
  }

  const { graphics, rows, missing } = joinData(geojson, places.rows);
  state.rows = rows;
  $("dataSource").textContent = `${rows.length - missing} of ${rows.length} counties joined · source: ${places.source}`;

  const fields = buildFields();
  const popupTemplate = { title: "{NAME} County", outFields: ["*"], content: popupContent };

  const countyLayer = new FeatureLayer({
    title: "Measure A",
    source: graphics,
    fields,
    objectIdField: "ObjectID",
    geometryType: "polygon",
    spatialReference: { wkid: 4326 },
    outFields: ["*"],
    popupTemplate
  });

  // Second copy of the same features, styled by Measure B, for the Swipe comparison.
  const compareLayer = new FeatureLayer({
    title: "Measure B",
    source: graphics.map((g) => g.clone()),
    fields,
    objectIdField: "ObjectID",
    geometryType: "polygon",
    spatialReference: { wkid: 4326 },
    outFields: ["*"],
    popupTemplate,
    visible: false,
    listMode: "hide"
  });

  const sketchLayer = new GraphicsLayer({ title: "Analysis area", listMode: "hide" });

  const map = new Map({ basemap: "gray-vector", layers: [countyLayer, compareLayer, sketchLayer] });

  const view = new MapView({
    container: "viewDiv",
    map,
    center: [-99.3, 31.3],
    zoom: 5,
    constraints: { minZoom: 4, snapToZoom: false },
    popup: { dockEnabled: false, dockOptions: { buttonEnabled: false } }
  });

  await view.when();
  await countyLayer.load();
  const countyLV = await view.whenLayerView(countyLayer);
  await reactiveUtils.whenOnce(() => !countyLV.updating);
  // Fit Texas in the view, leaving room on the right for the legend.
  await view.goTo({ target: countyLayer.fullExtent.clone().expand(1.05) }, { animate: false });
  const homeViewpoint = view.viewpoint.clone();

  // --- Standard navigation widgets ----------------------------------------
  view.ui.add(new Home({ view, viewpoint: homeViewpoint }), "top-left");
  view.ui.add(
    new BasemapToggle({ view, nextBasemap: "dark-gray-vector" }),
    "top-left"
  );
  const search = new Search({
    view,
    includeDefaultSources: false,
    sources: [
      {
        layer: countyLayer,
        searchFields: ["NAME"],
        displayField: "NAME",
        exactMatch: false,
        outFields: ["*"],
        name: "Texas counties",
        placeholder: "Find a county, e.g. Dallas",
        zoomScale: 1500000
      }
    ]
  });
  view.ui.add(search, { position: "top-right", index: 0 });

  const legend = new Legend({
    view,
    layerInfos: [
      { layer: countyLayer, title: "" },
      { layer: compareLayer, title: "" }
    ]
  });
  // Open the legend by default only when the map is tall enough that it won't hide Texas.
  const legendExpand = new Expand({ view, content: legend, expanded: view.height >= 480, expandTooltip: "Legend" });
  view.ui.add(legendExpand, "bottom-left");

  // --- Non-lab widget 1: Swipe (compare two measures) ------------------------
  // Created only while compare mode is on: a Swipe bound to the view clips its
  // leading layer even when the widget is not displayed.
  let swipe = null;
  function setSwipe(on) {
    if (on && !swipe) {
      swipe = new Swipe({
        view,
        leadingLayers: [countyLayer],
        trailingLayers: [compareLayer],
        position: 50,
        direction: "horizontal"
      });
      view.ui.add(swipe);
    } else if (!on && swipe) {
      view.ui.remove(swipe);
      swipe.destroy();
      swipe = null;
    }
  }

  // --- Non-lab widget 2: FeatureTable linked to the map ----------------------
  const table = new FeatureTable({
    view,
    layer: countyLayer,
    container: "tableDiv",
    multipleSelectionEnabled: true,
    tableTemplate: tableTemplate()
  });

  // Clicking a county on the map selects its row in the table.
  view.on("immediate-click", async (evt) => {
    const hit = await view.hitTest(evt, { include: [countyLayer, compareLayer] });
    const g = hit.results[0]?.graphic;
    if (!g) return;
    const id = g.attributes.ObjectID;
    if (!table.highlightIds.includes(id)) table.highlightIds.add(id);
    table.scrollToRow(id);
  });

  // --- Non-lab widget 3: HistogramRangeSlider (attribute filter) -------------
  let slider = null;
  async function buildSlider() {
    const field = fieldName(state.measureA, state.type);
    const v = values(field);
    const min = Math.floor(Math.min(...v) * 10) / 10;
    const max = Math.ceil(Math.max(...v) * 10) / 10;
    const hist = await histogram({ layer: countyLayer, field, numBins: 24, minValue: min, maxValue: max });
    const avg = weightedMean(state.rows, field);

    if (slider) slider.destroy();
    const holder = document.createElement("div");
    $("sliderDiv").replaceChildren(holder);
    slider = new HistogramRangeSlider({
      container: holder,
      bins: hist.bins,
      min,
      max,
      values: [min, max],
      precision: 1,
      rangeType: "between",
      average: avg,
      includedBarColor: COLORS_A[3],
      excludedBarColor: "#d9d9d9",
      labelFormatFunction: (val) => `${val.toFixed(1)}%`
    });
    state.filterRange = null;
    countyLayer.featureEffect = null;
    updateFilterSummary();

    const apply = () => {
      const [lo, hi] = slider.values;
      const full = lo <= min && hi >= max;
      state.filterRange = full ? null : [lo, hi];
      countyLayer.featureEffect = full
        ? null
        : new FeatureEffect({
            filter: { where: slider.generateWhereClause(field) },
            excludedEffect: "grayscale(100%) opacity(25%)",
            includedEffect: "drop-shadow(0px, 0px, 2px, #333)"
          });
      updateFilterSummary();
    };
    slider.on(["thumb-change", "thumb-drag", "segment-drag"], apply);
  }

  function updateFilterSummary() {
    const field = fieldName(state.measureA, state.type);
    if (!state.filterRange) {
      $("filterSummary").textContent = "Drag the handles to highlight counties in a range.";
      return;
    }
    const [lo, hi] = state.filterRange;
    const inRange = state.rows.filter((r) => r[field] != null && r[field] >= lo && r[field] <= hi);
    const adults = inRange.reduce((s, r) => s + (r.POP18 || 0), 0);
    $("filterSummary").innerHTML = `<b>${inRange.length}</b> counties between ${lo.toFixed(1)}% and ${hi.toFixed(
      1
    )}% · ${fmtInt(adults)} adults live there.`;
  }

  $("selectFiltered").addEventListener("click", () => {
    if (!state.filterRange) return;
    const field = fieldName(state.measureA, state.type);
    const [lo, hi] = state.filterRange;
    const ids = state.rows.filter((r) => r[field] != null && r[field] >= lo && r[field] <= hi).map((r) => r.ObjectID);
    table.highlightIds.removeAll();
    table.highlightIds.addMany(ids);
    table.filterBySelectionEnabled = true;
  });

  // --- Non-lab widget 4: Sketch + geometryEngine region profile --------------
  const sketch = new Sketch({
    view,
    layer: sketchLayer,
    container: "sketchDiv",
    creationMode: "single",
    availableCreateTools: ["polygon", "rectangle", "circle", "point"],
    visibleElements: {
      selectionTools: { "lasso-selection": false, "rectangle-selection": false },
      settingsMenu: false,
      undoRedoMenu: false
    }
  });

  sketch.on("create", (e) => {
    if (e.state === "start") sketchLayer.graphics.removeMany(sketchLayer.graphics.filter((g) => g !== e.graphic));
    if (e.state === "complete") analyzeRegion(e.graphic);
  });
  sketch.on("update", (e) => {
    if (e.state === "complete" && e.graphics[0]) analyzeRegion(e.graphics[0]);
  });

  async function analyzeRegion(graphic) {
    let geom = graphic.geometry;
    let label = "Drawn area";
    if (geom.type === "point") {
      // Point + distance -> geodesic buffer ("counties within N miles of here")
      const miles = Math.max(1, Number($("bufferMiles").value) || 50);
      geom = geometryEngine.geodesicBuffer(geom, miles, "miles");
      sketchLayer.add(
        new Graphic({
          geometry: geom,
          symbol: { type: "simple-fill", color: [0, 0, 0, 0.05], outline: { color: "#222", width: 1.5, style: "dash" } }
        })
      );
      label = `Within ${miles} miles of the point`;
    }
    const res = await countyLayer.queryFeatures({
      geometry: geom,
      spatialRelationship: "intersects",
      outFields: ["*"],
      returnGeometry: false
    });
    const ids = res.features.map((f) => f.attributes.ObjectID);
    const rowsIn = state.rows.filter((r) => ids.includes(r.ObjectID));
    state.lastRegion = { label, rowsIn };
    table.highlightIds.removeAll();
    table.highlightIds.addMany(ids);
    renderRegion();
  }

  function renderRegion() {
    const box = $("regionResult");
    if (!state.lastRegion || !state.lastRegion.rowsIn.length) {
      box.innerHTML = state.lastRegion ? "<p>No counties in that area.</p>" : "";
      return;
    }
    const { label, rowsIn } = state.lastRegion;
    const adults = rowsIn.reduce((s, r) => s + (r.POP18 || 0), 0);
    const rowsHtml = [state.measureA, state.measureB]
      .map((key) => {
        const f = fieldName(key, state.type);
        const reg = weightedMean(rowsIn, f);
        const tx = weightedMean(state.rows, f);
        const est = rowsIn.reduce((s, r) => s + ((r[f] ?? 0) / 100) * (r.POP18 || 0), 0);
        const top = [...rowsIn].filter((r) => r[f] != null).sort((x, y) => y[f] - x[f])[0];
        const pct = tx ? Math.min(100, (reg / (tx * 2)) * 100) : 0;
        return `<div class="reg-measure">
          <div class="reg-name">${measureByKey(key).label}</div>
          <div class="bar"><span style="width:${pct}%"></span><i style="left:50%"></i></div>
          <div class="reg-nums"><b>${fmt1(reg)}%</b> in area vs. ${fmt1(tx)}% statewide ·
            ≈${fmtInt(est)} adults · highest: ${top ? `${top.NAME} (${fmt1(top[f])}%)` : "–"}</div>
        </div>`;
      })
      .join("");
    box.innerHTML = `<p class="reg-head">${label}: <b>${rowsIn.length}</b> counties, <b>${fmtInt(
      adults
    )}</b> adults</p>${rowsHtml}
      <p class="note">Area values are weighted by adult population. The tick marks the statewide value.</p>`;
  }

  $("clearRegion").addEventListener("click", () => {
    sketchLayer.removeAll();
    state.lastRegion = null;
    table.highlightIds.removeAll();
    table.filterBySelectionEnabled = false;
    renderRegion();
  });

  // --- Non-lab widget 5 (renderer): bivariate relationship map ---------------
  async function relationshipRenderer() {
    const f1 = fieldName(state.measureA, state.type);
    const f2 = fieldName(state.measureB, state.type);
    const { renderer } = await relationshipRendererCreator.createRenderer({
      layer: countyLayer,
      view,
      field1: { field: f1 },
      field2: { field: f2 },
      numClasses: 3,
      classificationMethod: "quantile",
      defaultSymbolEnabled: false,
      outlineOptimizationEnabled: false
    });
    // Friendlier legend labels
    renderer.uniqueValueInfos.forEach((info) => (info.symbol.outline = { color: [255, 255, 255, 0.6], width: 0.4 }));
    return renderer;
  }

  // --- Table template --------------------------------------------------------
  function tableTemplate() {
    const fa = fieldName(state.measureA, state.type);
    const fb = fieldName(state.measureB, state.type);
    return new TableTemplate({
      columnTemplates: [
        { type: "field", fieldName: "NAME", label: "County" },
        { type: "field", fieldName: "POP18", label: "Adults 18+" },
        { type: "field", fieldName: fa, label: `${measureByKey(state.measureA).label} (%)` },
        { type: "field", fieldName: fb, label: `${measureByKey(state.measureB).label} (%)` },
        { type: "field", fieldName: "AREA_SQMI", label: "Area (sq mi)" },
        { type: "field", fieldName: "GEOID", label: "FIPS" }
      ]
    });
  }

  // --- Redraw everything when controls change --------------------------------
  async function refresh({ rebuildSlider = false } = {}) {
    const fa = fieldName(state.measureA, state.type);
    const fb = fieldName(state.measureB, state.type);

    countyLayer.title = `A: ${measureTitle(state.measureA)}`;
    compareLayer.title = `B: ${measureTitle(state.measureB)}`;
    compareLayer.renderer = choropleth(fb, COLORS_B, compareLayer.title);

    if (state.mode === "relationship") {
      setStatus("Classifying counties into a 3×3 relationship map…");
      countyLayer.renderer = await relationshipRenderer();
      countyLayer.title = `${measureByKey(state.measureA).label} × ${measureByKey(state.measureB).label}`;
    } else {
      countyLayer.renderer = choropleth(fa, COLORS_A, countyLayer.title);
    }

    compareLayer.visible = state.mode === "compare";
    setSwipe(state.mode === "compare");
    $("swipeHint").hidden = state.mode !== "compare";
    $("bivarHint").hidden = state.mode !== "relationship";

    table.tableTemplate = tableTemplate();
    if (rebuildSlider) await buildSlider();
    renderRegion();
    renderStateSummary();
    setStatus("");
  }

  function renderStateSummary() {
    const fa = fieldName(state.measureA, state.type);
    const fb = fieldName(state.measureB, state.type);
    // Pearson correlation between A and B across counties
    const pairs = state.rows.filter((r) => r[fa] != null && r[fb] != null).map((r) => [r[fa], r[fb]]);
    const n = pairs.length;
    const mx = pairs.reduce((s, p) => s + p[0], 0) / n;
    const my = pairs.reduce((s, p) => s + p[1], 0) / n;
    let sxy = 0,
      sxx = 0,
      syy = 0;
    for (const [x, y] of pairs) {
      sxy += (x - mx) * (y - my);
      sxx += (x - mx) ** 2;
      syy += (y - my) ** 2;
    }
    const r = sxy / Math.sqrt(sxx * syy);
    $("stateSummary").innerHTML = `Texas (adult-weighted): A = <b>${fmt1(weightedMean(state.rows, fa))}%</b>,
      B = <b>${fmt1(weightedMean(state.rows, fb))}%</b> · county-level correlation r = <b>${isNaN(r) ? "–" : r.toFixed(
      2
    )}</b> (n = ${n})`;
  }

  // --- Wire up controls -----------------------------------------------------
  populateSelect($("measureA"), state.measureA);
  populateSelect($("measureB"), state.measureB);

  $("measureA").addEventListener("change", (e) => {
    state.measureA = e.target.value;
    refresh({ rebuildSlider: true });
  });
  $("measureB").addEventListener("change", (e) => {
    state.measureB = e.target.value;
    refresh();
  });
  document.querySelectorAll("input[name=ptype]").forEach((el) =>
    el.addEventListener("change", (e) => {
      state.type = e.target.value;
      refresh({ rebuildSlider: true });
    })
  );
  document.querySelectorAll("#modeTabs button").forEach((btn) =>
    btn.addEventListener("click", () => {
      document.querySelectorAll("#modeTabs button").forEach((b) => b.classList.toggle("active", b === btn));
      state.mode = btn.dataset.mode;
      refresh();
    })
  );
  $("toggleTable").addEventListener("click", () => {
    document.body.classList.toggle("table-collapsed");
    $("toggleTable").textContent = document.body.classList.contains("table-collapsed") ? "Show table" : "Hide table";
  });
  $("csvBtn").addEventListener("click", () => exportCsv());

  function exportCsv() {
    const fa = fieldName(state.measureA, state.type);
    const fb = fieldName(state.measureB, state.type);
    const selected = table.highlightIds.length ? new Set(table.highlightIds.toArray()) : null;
    const rowsOut = state.rows.filter((r) => !selected || selected.has(r.ObjectID));
    const header = ["County", "FIPS", "Adults18plus", measureByKey(state.measureA).label, measureByKey(state.measureB).label];
    const lines = [header, ...rowsOut.map((r) => [r.NAME, r.GEOID, r.POP18, r[fa], r[fb]])]
      .map((l) => l.map((x) => `"${x ?? ""}"`).join(","))
      .join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([lines], { type: "text/csv" }));
    a.download = `texas_${state.measureA}_${state.measureB}.csv`;
    a.click();
  }

  await refresh({ rebuildSlider: true });
  document.body.classList.add("ready");

  // Exposed for the automated test harness only.
  window.__app = { view, countyLayer, compareLayer, table, sketchLayer, analyzeRegion, state, refresh, Graphic, Point, getSlider: () => slider };
}

function populateSelect(sel, selected) {
  sel.innerHTML = CATEGORIES.map(
    (cat) =>
      `<optgroup label="${cat}">${MEASURES.filter((m) => m.cat === cat)
        .map((m) => `<option value="${m.key}" ${m.key === selected ? "selected" : ""}>${m.label}</option>`)
        .join("")}</optgroup>`
  ).join("");
}

function setStatus(msg, isError = false) {
  const el = $("status");
  el.textContent = msg;
  el.hidden = !msg;
  el.classList.toggle("error", isError);
}

init().catch((err) => {
  console.error(err);
  setStatus(`Something went wrong: ${err.message}`, true);
});
