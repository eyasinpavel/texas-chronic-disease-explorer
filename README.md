# Texas Chronic Disease Explorer

GISC 6363 final project. A web GIS app built with the ArcGIS Maps SDK for JavaScript 4.31. It maps CDC PLACES county estimates of obesity and 32 related health measures for all 254 Texas counties.

**Live app:** https://eyasinpavel.github.io/texas-chronic-disease-explorer/

CDC publishes no estimates for Loving County (population about 60), so it appears in gray as "No estimate".

## Files

```
index.html               page layout, import map for the ArcGIS SDK
css/style.css            styles
js/app.js                all app logic (data join, layers, renderers, widgets, analysis)
js/measures.js           list of the 33 CDC PLACES measures and their labels
data/tx_counties.geojson Texas county boundaries (Census, 254 polygons)
data/places_tx.json      OPTIONAL local snapshot of the CDC data (see below)
```

## Data

- **CDC PLACES: County Data (GIS Friendly Format)**, dataset `i46a-9kgh`, read from
  `https://data.cdc.gov/resource/i46a-9kgh.json?stateabbr=TX&$limit=1000`
- **County boundaries:** U.S. Census Bureau cartographic boundary file, Texas subset, taken from the
  `plotly/datasets` GitHub mirror (`geojson-counties-fips.json`). Coordinates rounded to 4 decimals.

The two are joined in the browser on the 5-digit county FIPS code.

## Recommended: save a snapshot of the CDC data

The app first looks for `data/places_tx.json`. If that file is missing, it calls the CDC API live.
A saved snapshot keeps the app working during grading even if CDC changes or throttles its API.

1. Open the CDC URL above in a browser.
2. Save the page as `places_tx.json` into the `data/` folder (File > Save Page As, format "Raw data" or "JSON").
3. Reload the app. The note at the bottom of the left panel should say `source: local snapshot`.

## Run locally

The page uses ES modules and `fetch()`, so it has to be served over http rather than opened as a file:

```
cd texas-chronic-disease-explorer
python -m http.server 8000
```

Then open http://localhost:8000.

## Publish on GitHub Pages (the link you submit)

1. Create a public repository, e.g. `texas-chronic-disease-explorer`.
2. Upload every file and folder in this directory, keeping the structure.
3. In the repository go to **Settings > Pages**, set **Source** to *Deploy from a branch*, choose `main` and `/ (root)`, and save.
4. After a minute the app is live at `https://<your-username>.github.io/texas-chronic-disease-explorer/`.

## New widgets (four added; the assignment requires at least three)

| Widget | Use in the app |
|---|---|
| `Swipe` | Compare Measure A and Measure B on one map |
| `HistogramRangeSlider` (fed by `smartMapping/statistics/histogram`) | Filter counties by value with a `FeatureEffect` |
| `Sketch` (with `geometryEngine.geodesicBuffer` and a spatial query) | Profile a drawn region or a radius around a point |
| `FeatureTable` | Linked attribute table, selection, CSV export |

Also added, but not counted as a widget: the `smartMapping/renderers/relationship` renderer for a 3x3 bivariate map of A × B.

Also used: client-side `FeatureLayer` built from joined graphics, `Search` with a layer source, `Legend` in `Expand`, `Home`, `BasemapToggle`, a custom popup content function (value, 95% CI, gap to the Texas average, statewide rank).

## Notes

- Basemaps use the key-free `gray-vector` and `dark-gray-vector` styles, so no API key is needed.
- The SDK loads from Esri's ES-module CDN (`js.arcgis.com/4.31/@arcgis/core/`) through the import map in `index.html`.
- Texas averages in the app are weighted by adult population (`totalpop18plus`).

## References

- CDC. PLACES: County Data (GIS Friendly Format). data.cdc.gov, dataset i46a-9kgh.
- CDC. PLACES measure definitions. https://www.cdc.gov/places/measure-definitions/
- U.S. Census Bureau. Cartographic boundary files, counties.
- Esri. ArcGIS Maps SDK for JavaScript 4.31 API reference and samples. https://developers.arcgis.com/javascript/
- Code development was assisted by Claude (Anthropic).
