const ALLOWED_RADII = [0.2, 0.4, 0.6, 0.8, 1];
const DEFAULT_RADIUS_MILES = 0.2;

const radiusSelect = document.querySelector('[data-role="radius-select"]');
const introPanel = document.querySelector('[data-role="intro-panel"]');
const heroCopy = document.querySelector('[data-role="hero-copy"]');
const locateBtn = document.querySelector('[data-role="locate-btn"]');
const headerRefreshBtn = document.querySelector('[data-role="header-refresh"]');
const floatingBar = document.querySelector('[data-role="floating-bar"]');
const floatingRefreshBtn = document.querySelector('[data-role="floating-refresh-btn"]');
const statusBanner = document.querySelector('[data-role="status-banner"]');
const resultsHeader = document.querySelector('[data-role="results-header"]');
const resultsCount = document.querySelector('[data-role="results-count"]');
const resultsSub = document.querySelector('[data-role="results-sub"]');
const cardsContainer = document.querySelector('[data-role="cards-container"]');
const emptyState = document.querySelector('[data-role="empty-state"]');
const emptyTitle = document.querySelector('[data-role="empty-title"]');
const emptyCopy = document.querySelector('[data-role="empty-copy"]');
const emptyRetryBtn = document.querySelector('[data-role="empty-retry-btn"]');

const dialog = document.querySelector('[data-role="home-dialog"]');
const dialogCloseBtn = document.querySelector('[data-role="dialog-close"]');
const dialogScrollBody = document.querySelector('[data-role="dialog-scroll-body"]');
const dialogDistance = document.querySelector('[data-role="dialog-distance"]');
const galleryTrack = document.querySelector('[data-role="gallery-track"]');
const galleryPrev = document.querySelector('[data-role="gallery-prev"]');
const galleryNext = document.querySelector('[data-role="gallery-next"]');
const galleryCounter = document.querySelector('[data-role="gallery-counter"]');
const dialogPrice = document.querySelector('[data-role="dialog-price"]');
const dialogBadge = document.querySelector('[data-role="dialog-badge"]');
const dialogStreet = document.querySelector('[data-role="dialog-street"]');
const dialogCityline = document.querySelector('[data-role="dialog-cityline"]');
const dialogReduction = document.querySelector('[data-role="dialog-reduction"]');
const dialogStats = document.querySelector('[data-role="dialog-stats"]');
const dialogDetailsSection = document.querySelector('[data-role="dialog-details-section"]');
const dialogDetails = document.querySelector('[data-role="dialog-details"]');
const dialogMapsLink = document.querySelector('[data-role="dialog-maps-link"]');
const dialogListingLink = document.querySelector('[data-role="dialog-listing-link"]');

let currentHomes = [];
let currentRadius = DEFAULT_RADIUS_MILES;
let lastCoords = null;
let activeFetchController = null;
let currentSlideIndex = 0;
let currentSlideCount = 0;
let isLoading = false;

function formatRadiusLabel(radius) {
  return radius === 1 ? "1 mile" : `${radius} miles`;
}

function updateRadiusCopy() {
  heroCopy.textContent = `Check homes listed within ${formatRadiusLabel(
    currentRadius
  )} of your spot, ordered from closest to farthest.`;
}

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const numberFormatter = new Intl.NumberFormat("en-US");

function formatDistance(home) {
  if (typeof home.distanceMiles !== "number" || typeof home.distanceFeet !== "number") {
    return "Nearby";
  }

  let distLabel;
  if (home.distanceMiles < 0.1) {
    if (home.distanceFeet < 20) {
      distLabel = "< 20 ft";
    } else {
      const roundedFeet = Math.round(home.distanceFeet / 10) * 10;
      distLabel = `${numberFormatter.format(roundedFeet)} ft`;
    }
  } else {
    distLabel = `${home.distanceMiles.toFixed(2)} mi`;
  }

  return home.direction ? `${distLabel} · ${home.direction}` : distLabel;
}

function formatLotSize(home) {
  if (typeof home.lotSize !== "number" || home.lotSize <= 0) return null;
  if (home.lotUnit && home.lotUnit.toLowerCase().includes("acre")) {
    const formatted =
      home.lotSize < 1 ? home.lotSize.toFixed(2) : home.lotSize.toFixed(1);
    return `${formatted} ac`;
  }
  return `${numberFormatter.format(Math.round(home.lotSize))} sq ft`;
}

function createPlaceholderNode() {
  const wrap = document.createElement("div");
  wrap.className = "card-photo-placeholder";
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "42");
  svg.setAttribute("height", "42");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.6");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");

  const path1 = document.createElementNS(svgNS, "path");
  path1.setAttribute("d", "M3 10.5L12 3l9 7.5");
  const path2 = document.createElementNS(svgNS, "path");
  path2.setAttribute("d", "M5.5 9.5V20a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V9.5");
  const path3 = document.createElementNS(svgNS, "path");
  path3.setAttribute("d", "M9.5 21v-6.5h5V21");

  svg.append(path1, path2, path3);
  wrap.append(svg);
  return wrap;
}

function setLoadingState(loading, message = "") {
  isLoading = loading;
  locateBtn.disabled = loading;
  headerRefreshBtn.disabled = loading;
  floatingRefreshBtn.disabled = loading;
  emptyRetryBtn.disabled = loading;

  if (loading) {
    statusBanner.hidden = false;
    statusBanner.dataset.tone = "info";
    statusBanner.replaceChildren();

    const spinner = document.createElement("span");
    spinner.className = "spinner";
    spinner.setAttribute("aria-hidden", "true");

    const text = document.createElement("span");
    text.textContent = message;

    statusBanner.append(spinner, text);
  }
}

function showError(message) {
  statusBanner.hidden = false;
  statusBanner.dataset.tone = "error";
  statusBanner.textContent = message;
}

function clearStatus() {
  statusBanner.hidden = true;
  statusBanner.replaceChildren();
}

function renderSkeletons() {
  cardsContainer.replaceChildren();
  for (let i = 0; i < 3; i += 1) {
    const card = document.createElement("div");
    card.className = "skeleton-card";
    card.setAttribute("aria-hidden", "true");

    const media = document.createElement("div");
    media.className = "skeleton-media";

    const body = document.createElement("div");
    body.className = "skeleton-body";

    const line1 = document.createElement("div");
    line1.className = "skeleton-line skeleton-line-lg";
    const line2 = document.createElement("div");
    line2.className = "skeleton-line skeleton-line-md";
    const line3 = document.createElement("div");
    line3.className = "skeleton-line skeleton-line-sm";

    body.append(line1, line2, line3);
    card.append(media, body);
    cardsContainer.append(card);
  }
}

function buildQuickSpecs(home) {
  const parts = [];
  if (home.beds !== null) parts.push(`${home.beds} bd`);
  if (home.baths !== null) parts.push(`${home.baths} ba`);
  if (home.sqft !== null) parts.push(`${numberFormatter.format(home.sqft)} sq ft`);
  return parts.join(" · ");
}

function createHomeCard(home, index) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "home-card";
  button.addEventListener("click", () => openHomeDialog(home));

  const media = document.createElement("div");
  media.className = "card-media";

  const firstImage = home.images?.[0];
  if (firstImage) {
    const img = document.createElement("img");
    img.className = "card-photo";
    img.src = firstImage;
    img.alt = `Exterior photo of ${home.street}`;
    img.decoding = "async";

    if (index === 0) {
      img.fetchPriority = "high";
    } else if (index >= 2) {
      img.loading = "lazy";
    }

    img.addEventListener("error", () => {
      img.replaceWith(createPlaceholderNode());
    });
    media.append(img);
  } else {
    media.append(createPlaceholderNode());
  }

  const badges = document.createElement("div");
  badges.className = "card-badges";

  const distancePill = document.createElement("span");
  distancePill.className = "distance-pill";
  distancePill.textContent = formatDistance(home);
  badges.append(distancePill);

  if (index === 0 && typeof home.distanceMiles === "number") {
    const closest = document.createElement("span");
    closest.className = "closest-tag";
    closest.textContent = "Closest";
    badges.append(closest);
  } else if (home.priceReduction) {
    const drop = document.createElement("span");
    drop.className = "closest-tag";
    drop.textContent = "Price drop";
    badges.append(drop);
  }

  media.append(badges);

  const body = document.createElement("div");
  body.className = "card-body";

  const topRow = document.createElement("div");
  topRow.className = "card-top-row";

  const price = document.createElement("p");
  price.className = "card-price";
  price.textContent = home.price;

  const chevron = document.createElement("span");
  chevron.className = "card-chevron";
  chevron.setAttribute("aria-hidden", "true");
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "18");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2.2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  const path = document.createElementNS(svgNS, "path");
  path.setAttribute("d", "M9 18l6-6-6-6");
  svg.append(path);
  chevron.append(svg);

  topRow.append(price, chevron);

  const street = document.createElement("p");
  street.className = "card-street";
  street.textContent = home.street;

  body.append(topRow, street);

  const specsText = buildQuickSpecs(home);
  if (specsText) {
    const specs = document.createElement("p");
    specs.className = "card-specs";
    specs.textContent = specsText;
    body.append(specs);
  }

  button.append(media, body);
  return button;
}

function renderHomes(homes) {
  currentHomes = homes;
  introPanel.hidden = true;
  headerRefreshBtn.hidden = false;
  floatingBar.hidden = false;

  if (!homes.length) {
    resultsHeader.hidden = true;
    cardsContainer.replaceChildren();
    emptyState.hidden = false;
    emptyTitle.textContent = "No homes for sale right here";
    emptyCopy.textContent = `We didn't spot any active listings within ${formatRadiusLabel(
      currentRadius
    )} of your location. Try a wider radius above or move closer.`;
    return;
  }

  emptyState.hidden = true;
  resultsHeader.hidden = false;
  resultsCount.textContent =
    homes.length === 1
      ? "1 home for sale nearby"
      : `${homes.length} homes for sale nearby`;
  resultsSub.textContent = `Within ${formatRadiusLabel(
    currentRadius
  )} · Closest to farthest · Tap for details`;

  const fragment = document.createDocumentFragment();
  homes.forEach((home, idx) => {
    fragment.append(createHomeCard(home, idx));
  });
  cardsContainer.replaceChildren(fragment);
}

/* Top-layer exit fallback per modern-web-guidance */
let supportsDisplayTransition;
function canTransitionDisplay() {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (!window.CSS?.supports?.("transition-behavior", "allow-discrete") || !document.body) {
    return false;
  }
  const probe = document.createElement("div");
  probe.style.cssText = "transition: display 1s allow-discrete !important; display: block;";
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = "none";
  supportsDisplayTransition = getComputedStyle(probe).display === "block";
  probe.remove();
  return supportsDisplayTransition;
}

function supportsTopLayerExit() {
  return Boolean(window.CSS?.supports?.("overlay", "auto") && canTransitionDisplay());
}

async function closeTopLayer(element) {
  if (!element.open) return;

  if (!supportsTopLayerExit()) {
    if (element.hasAttribute("data-closing")) return;
    element.setAttribute("data-closing", "");
    const animations = element.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((resolve) => setTimeout(resolve, 600)),
      ]);
    }
    if (!element.hasAttribute("data-closing")) return;
    element.removeAttribute("data-closing");
  }

  element.close();
}

function updateGalleryControls() {
  if (currentSlideCount <= 1) {
    galleryPrev.hidden = true;
    galleryNext.hidden = true;
    galleryCounter.hidden = true;
    return;
  }

  galleryPrev.hidden = currentSlideIndex <= 0;
  galleryNext.hidden = currentSlideIndex >= currentSlideCount - 1;
  galleryCounter.hidden = false;
  galleryCounter.textContent = `${currentSlideIndex + 1} / ${currentSlideCount}`;
}

function scrollToSlide(index) {
  const clamped = Math.max(0, Math.min(index, currentSlideCount - 1));
  currentSlideIndex = clamped;
  galleryTrack.scrollTo({
    left: clamped * galleryTrack.clientWidth,
    behavior: "smooth",
  });
  updateGalleryControls();
}

function openHomeDialog(home) {
  dialog.removeAttribute("data-closing");
  dialogDistance.textContent = formatDistance(home);
  dialogPrice.textContent = home.price;
  dialogStreet.textContent = home.street;

  const cityParts = [home.city, home.state].filter(Boolean).join(", ");
  const cityLine = [cityParts, home.zipcode].filter(Boolean).join(" ");
  const fallbackAddress = home.address && home.address !== home.street ? home.address : "";
  dialogCityline.textContent = cityLine || fallbackAddress;
  dialogCityline.hidden = !dialogCityline.textContent;

  const badgeLabel = home.statusText || home.tag;
  if (badgeLabel) {
    dialogBadge.hidden = false;
    dialogBadge.textContent = badgeLabel;
  } else {
    dialogBadge.hidden = true;
  }

  if (home.priceReduction) {
    dialogReduction.hidden = false;
    dialogReduction.textContent = `Price reduced ${home.priceReduction}`;
  } else {
    dialogReduction.hidden = true;
  }

  // Build photo gallery
  galleryTrack.replaceChildren();
  const photos = home.images?.length ? home.images : [];
  currentSlideIndex = 0;
  currentSlideCount = photos.length;

  if (photos.length) {
    photos.forEach((src, idx) => {
      const slide = document.createElement("div");
      slide.className = "gallery-slide";

      const img = document.createElement("img");
      img.src = src;
      img.alt = `Photo ${idx + 1} of ${home.street}`;
      img.decoding = "async";
      if (idx > 0) {
        img.fetchPriority = "low";
        img.loading = "lazy";
      }
      img.addEventListener("error", () => {
        img.replaceWith(createPlaceholderNode());
      });

      slide.append(img);
      galleryTrack.append(slide);
    });
  } else {
    const slide = document.createElement("div");
    slide.className = "gallery-slide";
    slide.append(createPlaceholderNode());
    galleryTrack.append(slide);
  }
  galleryTrack.scrollLeft = 0;
  updateGalleryControls();

  // Key stats grid
  const stats = [];
  if (home.beds !== null) stats.push({ label: "Beds", value: String(home.beds) });
  if (home.baths !== null) stats.push({ label: "Baths", value: String(home.baths) });
  if (home.sqft !== null) {
    stats.push({ label: "Living Area", value: `${numberFormatter.format(home.sqft)} sq ft` });
  }
  const lotFormatted = formatLotSize(home);
  if (lotFormatted) stats.push({ label: "Lot Size", value: lotFormatted });
  if (home.homeType) stats.push({ label: "Type", value: home.homeType });
  if (home.daysOnMarket !== null) {
    stats.push({
      label: "On Market",
      value: home.daysOnMarket === 1 ? "1 day" : `${home.daysOnMarket} days`,
    });
  }

  dialogStats.replaceChildren();
  dialogStats.hidden = stats.length === 0;
  for (const stat of stats) {
    const tile = document.createElement("div");
    tile.className = "stat-tile";

    const dd = document.createElement("dd");
    dd.className = "stat-value";
    dd.textContent = stat.value;

    const dt = document.createElement("dt");
    dt.className = "stat-label";
    dt.textContent = stat.label;

    tile.append(dd, dt);
    dialogStats.append(tile);
  }

  // Extra details list
  const extraRows = [];
  if (home.estimatedValue !== null) {
    extraRows.push(["Estimated value", currencyFormatter.format(home.estimatedValue)]);
  }
  if (home.estimatedRent !== null) {
    extraRows.push(["Estimated rent", `${currencyFormatter.format(home.estimatedRent)}/mo`]);
  }
  if (home.taxAssessedValue !== null) {
    extraRows.push(["Tax assessment", currencyFormatter.format(home.taxAssessedValue)]);
  }
  if (home.listingType) {
    extraRows.push(["Listing type", home.listingType]);
  }
  if (home.broker) {
    extraRows.push(["Listed by", home.broker]);
  }
  if (home.has3dTour) {
    extraRows.push(["Virtual tour", "3D tour available"]);
  }

  dialogDetails.replaceChildren();
  if (extraRows.length) {
    dialogDetailsSection.hidden = false;
    for (const [label, value] of extraRows) {
      const row = document.createElement("div");
      row.className = "detail-row";
      const dt = document.createElement("dt");
      dt.textContent = label;
      const dd = document.createElement("dd");
      dd.textContent = value;
      row.append(dt, dd);
      dialogDetails.append(row);
    }
  } else {
    dialogDetailsSection.hidden = true;
  }

  // Action buttons
  if (home.latitude !== null && home.longitude !== null) {
    dialogMapsLink.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${home.latitude},${home.longitude}`
    )}`;
    dialogMapsLink.hidden = false;
  } else if (home.address) {
    dialogMapsLink.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      home.address
    )}`;
    dialogMapsLink.hidden = false;
  } else {
    dialogMapsLink.hidden = true;
  }

  if (home.listingUrl) {
    dialogListingLink.href = home.listingUrl;
    dialogListingLink.hidden = false;
  } else {
    dialogListingLink.hidden = true;
  }

  dialogScrollBody.scrollTop = 0;
  dialog.showModal();
}

async function fetchNearbyHomes(lat, lon) {
  lastCoords = { lat, lon };

  if (activeFetchController) {
    activeFetchController.abort();
  }
  const controller = new AbortController();
  activeFetchController = controller;

  setLoadingState(
    true,
    `Looking for homes for sale within ${formatRadiusLabel(currentRadius)}...`
  );
  if (!currentHomes.length) {
    introPanel.hidden = true;
    emptyState.hidden = true;
    resultsHeader.hidden = true;
    renderSkeletons();
  }

  try {
    const params = new URLSearchParams({
      lat: lat.toFixed(6),
      lon: lon.toFixed(6),
      radius: String(currentRadius),
    });

    const response = await fetch(`/api/nearby-homes?${params.toString()}`, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.error || "Unable to load nearby homes right now.");
    }

    if (activeFetchController !== controller) return;
    clearStatus();
    renderHomes(Array.isArray(data.homes) ? data.homes : []);
  } catch (err) {
    if (err?.name === "AbortError") return;
    if (!currentHomes.length) {
      cardsContainer.replaceChildren();
      introPanel.hidden = false;
    }
    showError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
  } finally {
    if (activeFetchController === controller) {
      activeFetchController = null;
      setLoadingState(false);
    }
  }
}

function getCurrentPosition() {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new Error("Location services aren't available in this browser."));
      return;
    }

    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 12000,
      maximumAge: 15000,
    });
  });
}

function describeLocationError(error) {
  if (!error || typeof error.code !== "number") {
    return error?.message || "Couldn't determine your location. Please try again.";
  }

  switch (error.code) {
    case 1:
      return "Location access was denied. Enable location permissions in your browser settings and try again.";
    case 2:
      return "Your location couldn't be determined right now. Make sure GPS or Wi-Fi is enabled and try again.";
    case 3:
      return "Getting your location took too long. Step outside or try again in a moment.";
    default:
      return "Couldn't determine your location. Please try again.";
  }
}

async function locateAndSearch() {
  if (isLoading) return;

  setLoadingState(true, "Pinpointing your location...");
  try {
    const position = await getCurrentPosition();
    const { latitude, longitude } = position.coords;
    await fetchNearbyHomes(latitude, longitude);
  } catch (err) {
    setLoadingState(false);
    showError(describeLocationError(err));
  }
}

// Event bindings
radiusSelect.addEventListener("change", () => {
  const chosen = Number(radiusSelect.value);
  if (!ALLOWED_RADII.includes(chosen)) return;
  currentRadius = chosen;
  updateRadiusCopy();
  if (lastCoords) {
    fetchNearbyHomes(lastCoords.lat, lastCoords.lon);
  }
});

locateBtn.addEventListener("click", locateAndSearch);
headerRefreshBtn.addEventListener("click", locateAndSearch);
floatingRefreshBtn.addEventListener("click", locateAndSearch);
emptyRetryBtn.addEventListener("click", locateAndSearch);

dialogCloseBtn.addEventListener("click", () => closeTopLayer(dialog));

dialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  closeTopLayer(dialog);
});

// Fallback for browsers without closedby="any" support (e.g. Safari)
if (!("closedBy" in HTMLDialogElement.prototype)) {
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    const isInsideDialog =
      rect.top <= event.clientY &&
      event.clientY <= rect.top + rect.height &&
      rect.left <= event.clientX &&
      event.clientX <= rect.left + rect.width;

    if (isInsideDialog) return;
    closeTopLayer(dialog);
  });
}

galleryPrev.addEventListener("click", () => scrollToSlide(currentSlideIndex - 1));
galleryNext.addEventListener("click", () => scrollToSlide(currentSlideIndex + 1));

galleryTrack.addEventListener("scroll", () => {
  if (!galleryTrack.clientWidth || currentSlideCount <= 1) return;
  const idx = Math.round(galleryTrack.scrollLeft / galleryTrack.clientWidth);
  if (idx !== currentSlideIndex) {
    currentSlideIndex = idx;
    updateGalleryControls();
  }
}, { passive: true });

// Support direct coordinate & radius query params (e.g. ?lat=30.2672&lon=-97.7431&radius=0.6) or auto-scan if permission already granted
async function init() {
  const params = new URLSearchParams(window.location.search);
  const queryRadius = Number(params.get("radius"));
  if (ALLOWED_RADII.includes(queryRadius)) {
    currentRadius = queryRadius;
    radiusSelect.value = String(queryRadius);
  }
  updateRadiusCopy();

  const queryLat = params.get("lat");
  const queryLon = params.get("lon");

  if (queryLat !== null && queryLon !== null) {
    const lat = Number(queryLat);
    const lon = Number(queryLon);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      await fetchNearbyHomes(lat, lon);
      return;
    }
  }

  if (navigator.permissions?.query) {
    try {
      const permission = await navigator.permissions.query({ name: "geolocation" });
      if (permission.state === "granted") {
        locateAndSearch();
      }
    } catch {
      // Ignore browsers that do not support querying geolocation permissions
    }
  }
}

init();
