/**
 * Forem Job Filter - Content Script
 * ==================================
 * Injects a modern filtering panel with interactive tags.
 *
 * Responsibilities:
 * - Detect and filter job offers in real-time
 * - Handle user interactions (add/remove keywords via tags)
 * - Display live counter of filtered offers
 * - Communicate with background for persistence (via message passing)
 *
 * Architecture:
 * - No external dependencies (vanilla JS)
 * - Compatible Chrome & Firefox (cross-browser API wrappers)
 * - Message passing with background.js for separation of concerns
 * - MutationObserver for watching dynamic DOM changes
 * - Immutable state and functional approach for maintainability
 */

const API = typeof browser !== "undefined" ? browser : chrome;

const STORAGE_KEYS = {
  blacklist: "blacklist",
  whitelist: "whitelist",
  options: "filterOptions"
};

const JOB_CARD_SELECTOR = [
  ".job-offer-card",
  ".job-offer",
  ".refCardContainer.formated-card-container",
  ".formated-card-container",
  "a.formated-card-content",
  "a.refContent.formated-card-content",
  ".formated-card-content",
  "[class*='job-offer']"
].join(", ");

const JOB_CARD_ROOT_SELECTOR = ".refCardContainer.formated-card-container, .formated-card-container, .job-offer-card, .job-offer";

/** @type {Object} Application state */
const state = {
  blacklist: [],
  whitelist: [],
  filterEnabled: true
};

let panelRefs = null;
let filterTimer = null;
let mutationObserver = null;

/**
 * Normalize text for matching: removes accents, handles invisible chars, converts to lowercase
 * @param {string} value - Text to normalize
 * @returns {string} Normalized text
 */
function normalizeTextForMatch(value) {
  const clean = String(value || "")
    // Remove zero-width characters and BOM
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    // Replace non-breaking space with regular space
    .replace(/\u00A0/g, " ")
    // Normalize Unicode (NFD) to decompose accents
    .normalize("NFD")
    // Remove diacritical marks
    .replace(/[\u0300-\u036F]/g, "")
    // Collapse multiple spaces into one
    .replace(/\s+/g, " ")
    .trim();

  return clean.toLowerCase();
}

/**
 * Deduplicate and normalize keywords list
 * @param {string[]} list - List of keywords
 * @returns {string[]} Deduplicated and normalized keywords
 */
function normalizeKeywords(list) {
  const seen = new Set();
  const output = [];

  list.forEach((item) => {
    const keyword = normalizeTextForMatch(item);
    if (!keyword || seen.has(keyword)) {
      return;
    }
    seen.add(keyword);
    output.push(keyword);
  });

  return output;
}

/**
 * Retrieve state from storage via background script
 * @returns {Promise<Object>} Storage data or empty object on error
 */
function storageGet() {
  return new Promise((resolve) => {
    API.runtime.sendMessage({ type: "loadState" }, (response) => {
      if (response && response.success) {
        resolve(response.data);
      } else {
        console.error("[Content] loadState error:", response?.error);
        resolve({});
      }
    });
  });
}

/**
 * Persist state to storage via background script
 * @param {Object} data - Data to save
 * @returns {Promise<void>}
 */
function storageSet(data) {
  return new Promise((resolve) => {
    API.runtime.sendMessage(
      {
        type: "saveState",
        blacklist: data[STORAGE_KEYS.blacklist] || [],
        whitelist: data[STORAGE_KEYS.whitelist] || [],
        options: data[STORAGE_KEYS.options] || {}
      },
      (response) => {
        if (response && response.success) {
          resolve();
        } else {
          console.error("[Content] saveState error:", response?.error);
          resolve();
        }
      }
    );
  });
}

/**
 * Get all unique job card DOM elements from the page
 * @returns {HTMLElement[]} Array of unique job card elements
 */
function getJobCards() {
  const directCards = Array.from(document.querySelectorAll(JOB_CARD_SELECTOR));
  const titleFallbackCards = Array.from(document.querySelectorAll(".offre-card-title"))
    .map((title) => title.closest(`${JOB_CARD_ROOT_SELECTOR}, a.formated-card-content, a.refContent, .formated-card-content`))
    .filter(Boolean);

  const uniqueCards = [];
  const seen = new Set();

  [...directCards, ...titleFallbackCards].forEach((card) => {
    const cardRoot = card.closest(JOB_CARD_ROOT_SELECTOR) || card;
    if (seen.has(cardRoot)) {
      return;
    }
    seen.add(cardRoot);
    uniqueCards.push(cardRoot);
  });

  return uniqueCards;
}

/**
 * Determine if a job should be hidden based on filters
 * @param {string} text - Job offer text content
 * @returns {boolean} True if job should be hidden
 */
function shouldHideJob(text) {
  if (!text) return false;

  const source = normalizeTextForMatch(text);

  // Whitelist has priority: if match found, keep visible
  if (state.whitelist.length > 0 && state.whitelist.some(needle => source.includes(needle))) {
    return false;
  }

  // Blacklist: hide if match found
  return state.blacklist.some(needle => source.includes(needle));
}

/**
 * Apply filtering to all job cards and return statistics
 * @returns {Object} Object with hiddenCount and totalCount
 */
function filterJobs() {
  const jobCards = getJobCards();
  let hiddenCount = 0;

  jobCards.forEach((job) => {
    if (!state.filterEnabled) {
      job.style.display = "";
      return;
    }
    
    const text = job.innerText || job.textContent || "";
    const hide = shouldHideJob(text);
    job.style.display = hide ? "none" : "";
    if (hide) {
      hiddenCount += 1;
    }
  });

  return {
    hiddenCount,
    totalCount: jobCards.length
  };
}

/**
 * Update filter statistics display
 * @returns {void}
 */
function renderStats() {
  if (!panelRefs) {
    return;
  }

  const stats = filterJobs();

  if (!state.filterEnabled) {
    panelRefs.hiddenCount.textContent = `Filter disabled • ${stats.totalCount} offer${stats.totalCount !== 1 ? 's' : ''}`;
    return;
  }

  panelRefs.hiddenCount.textContent = `${stats.hiddenCount} hidden / ${stats.totalCount}`;
}

/**
 * Persist current state to storage
 * @returns {Promise<void>}
 */
async function persistState() {
  await storageSet({
    [STORAGE_KEYS.blacklist]: state.blacklist,
    [STORAGE_KEYS.whitelist]: state.whitelist,
    [STORAGE_KEYS.options]: {
      filterEnabled: state.filterEnabled
    }
  });
}

/**
 * Apply state changes: re-render UI and optionally persist
 * @param {Object} options - Options object
 * @param {boolean} options.skipPersist - If true, don't persist to storage
 * @returns {Promise<void>}
 */
async function applyState(options = {}) {
  renderStats();

  if (!options.skipPersist) {
    await persistState();
  }

  syncUiFromState();
}

/**
 * Display status message to user
 * @param {string} message - Message to display
 * @returns {void}
 */
function setStatus(message) {
  if (!panelRefs) return;
  panelRefs.status.textContent = message;
}

/**
 * Escape HTML to prevent XSS injection
 * @param {string} text - Text to escape
 * @returns {string} Escaped HTML-safe text
 */
function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

/**
 * Render interactive tags for a keyword list
 * @param {string[]} list - List of keywords
 * @param {HTMLElement} containerRef - Container element where tags go
 * @param {string} listName - Name of list ('blacklist' or 'whitelist')
 * @returns {void}
 */
function renderTags(list, containerRef, listName) {
  const isWhitelist = listName === 'whitelist';
  containerRef.innerHTML = "";
  list.forEach((keyword) => {
    const tag = document.createElement("span");
    tag.className = isWhitelist ? "jf-tag jf-tag-whitelist" : "jf-tag jf-tag-blacklist";
    tag.innerHTML = `${isWhitelist ? '✓ ' : ''}${escapeHtml(keyword)}<button class="jf-tag-remove">×</button>`;
    tag.querySelector(".jf-tag-remove").addEventListener("click", async (e) => {
      e.stopPropagation();
      state[listName] = state[listName].filter((k) => k !== keyword);
      await applyState();
      const action = listName === 'blacklist' ? 'Removed' : 'Whitelist removed';
      setStatus(`${action}: ${keyword}`);
    });
    containerRef.appendChild(tag);
  });
}

/**
 * Sync UI elements with current state
 * @returns {void}
 */
function syncUiFromState() {
  if (!panelRefs) {
    return;
  }

  panelRefs.toggleFilter.textContent = state.filterEnabled ? "⊙ Active" : "⊘ Inactive";
  panelRefs.toggleFilter.style.background = state.filterEnabled ? "#31a24c" : "#d32f2f";

  renderTags(state.blacklist, panelRefs.blacklistTags, 'blacklist');
  renderTags(state.whitelist, panelRefs.whitelistTags, 'whitelist');
}

/**
 * Load state from storage and populate application state
 * @returns {Promise<void>}
 */
async function loadState() {
  const data = await storageGet();

  if (Array.isArray(data[STORAGE_KEYS.blacklist])) {
    state.blacklist = normalizeKeywords(data[STORAGE_KEYS.blacklist]);
  }

  if (Array.isArray(data[STORAGE_KEYS.whitelist])) {
    state.whitelist = normalizeKeywords(data[STORAGE_KEYS.whitelist]);
  }

  const savedOptions = data.options || {};
  state.filterEnabled = savedOptions.filterEnabled !== false;
}

function createPanel() {
  // ===== CREATE PANEL HTML =====
  // Styles are loaded from styles.css via manifest.json
  const panel = document.createElement("div");
  panel.id = "forem-job-filter-panel";
  panel.innerHTML = `
    <div class="jf-header">
      <strong>🎯 Forem Job Filter</strong>
      <button class="jf-toggle-btn" id="jfToggleBody" title="Show/hide">−</button>
    </div>
    <div id="jfBody" class="jf-body">
      
      <div class="jf-section">
        <div class="jf-section-title">Main Filter</div>
        <button id="toggleFilter" class="jf-toggle-filter">⊙ Active</button>
      </div>

      <div class="jf-section">
        <div class="jf-section-title">Blacklist (hide)</div>
        <div id="blacklistTags" class="jf-tags-container"></div>
        <div class="jf-input-row">
          <input id="blacklistInput" type="text" placeholder="+ Add keyword (Enter)" />
          <button id="addBlacklistBtn" class="jf-btn-add-combined" title="Add"><span class="jf-add-plus">+</span><span class="jf-add-text">Add</span></button>
        </div>
      </div>

      <div class="jf-section">
        <div class="jf-section-title">Whitelist (force show)</div>
        <div id="whitelistTags" class="jf-tags-container"></div>
        <div class="jf-input-row">
          <input id="whitelistInput" type="text" placeholder="+ Add priority (Enter)" />
          <button id="addWhitelistBtn" class="jf-btn-add-combined" title="Add"><span class="jf-add-plus">+</span><span class="jf-add-text">Add</span></button>
        </div>
      </div>

      <div id="hiddenCount" class="jf-counter">0 hidden / 0</div>
      <div id="status" class="jf-status">Ready.</div>
    </div>
  `;

  document.body.appendChild(panel);

  // ===== RÉFÉRENCES =====
  panelRefs = {
    body: panel.querySelector("#jfBody"),
    toggleBody: panel.querySelector("#jfToggleBody"),
    toggleFilter: panel.querySelector("#toggleFilter"),
    blacklistInput: panel.querySelector("#blacklistInput"),
    blacklistTags: panel.querySelector("#blacklistTags"),
    whitelistInput: panel.querySelector("#whitelistInput"),
    whitelistTags: panel.querySelector("#whitelistTags"),
    hiddenCount: panel.querySelector("#hiddenCount"),
    status: panel.querySelector("#status")
  };

  // ===== EVENT LISTENERS =====

  // Toggle panel visibility
  panelRefs.toggleBody.addEventListener("click", () => {
    const isHidden = panelRefs.body.classList.contains("hidden");
    if (isHidden) {
      panelRefs.body.classList.remove("hidden");
      panelRefs.toggleBody.textContent = "−";
    } else {
      panelRefs.body.classList.add("hidden");
      panelRefs.toggleBody.textContent = "+";
    }
  });

  // Filter toggle ON/OFF
  panelRefs.toggleFilter.addEventListener("click", async () => {
    state.filterEnabled = !state.filterEnabled;
    await applyState();
    setStatus(state.filterEnabled ? "Filter enabled." : "Filter disabled.");
  });

  // Blacklist & Whitelist: event delegation on panel
  async function addKeyword(listName, inputRef) {
    const word = inputRef.value.trim();
    if (!word) {
      setStatus(listName === 'blacklist' ? "Enter a keyword." : "Enter a priority.");
      return;
    }
    state[listName] = normalizeKeywords([...state[listName], word]);
    inputRef.value = "";
    await applyState();
    setStatus(listName === 'blacklist' ? `Added: ${word}` : `Whitelist: ${word}`);
  }

  panel.addEventListener("keypress", async (event) => {
    if (event.key !== "Enter") return;
    if (event.target === panelRefs.blacklistInput) await addKeyword('blacklist', panelRefs.blacklistInput);
    if (event.target === panelRefs.whitelistInput) await addKeyword('whitelist', panelRefs.whitelistInput);
  });

  panel.addEventListener("click", async (event) => {
    const btn = event.target.closest("#addBlacklistBtn");
    const btnW = event.target.closest("#addWhitelistBtn");
    if (btn) await addKeyword('blacklist', panelRefs.blacklistInput);
    if (btnW) await addKeyword('whitelist', panelRefs.whitelistInput);
  });

}

/**
 * Setup MutationObserver to watch for dynamic DOM changes
 * Disconnects automatically on page unload
 * @returns {void}
 */
function observeDynamicContent() {
  mutationObserver = new MutationObserver(() => {
    if (filterTimer) {
      clearTimeout(filterTimer);
    }
    filterTimer = setTimeout(() => {
      renderStats();
    }, 120);
  });

  mutationObserver.observe(document.body, {
    childList: true,
    subtree: true
  });

  // Cleanup on unload
  window.addEventListener("beforeunload", () => {
    if (mutationObserver) {
      mutationObserver.disconnect();
    }
    if (filterTimer) {
      clearTimeout(filterTimer);
    }
  });
}

/**
 * Initialize the extension: load state, create UI, setup observers
 * @returns {Promise<void>}
 */
async function init() {
  try {
    await loadState();
    createPanel();
    await applyState({ skipPersist: true });
    observeDynamicContent();
    console.log("[Content] ForemJobFilter initialized");
  } catch (error) {
    console.error("[Content] Initialization failed:", error);
  }
}

init();