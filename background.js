/**
 * Forem Job Filter - Background Service Worker
 * =============================================
 * Manages data persistence and message relay with content scripts.
 * This file centralizes all storage operations for maintainability.
 *
 * Responsibilities:
 * - Listen to messages from content scripts
 * - Read/write from browser storage
 * - Route messages to appropriate handlers
 *
 * Architecture:
 * - Async message passing (cross-browser compatible)
 * - Single abstraction layer for storage
 * - Ready to support future popup/panels
 */

const API = typeof browser !== "undefined" ? browser : chrome;

const STORAGE_KEYS = {
  blacklist: "blacklist",
  whitelist: "whitelist",
  options: "filterOptions"
};

/**
 * Retrieve data from browser storage (cross-browser compatible)
 * @param {string[]} keys - Keys to retrieve
 * @returns {Promise<Object>} Resolved storage object
 */
async function storageGet(keys) {
  return new Promise((resolve) => {
    API.storage.local.get(keys, (result) => {
      resolve(result || {});
    });
  });
}

/**
 * Write data to browser storage (cross-browser compatible)
 * @param {Object} data - Data to persist
 * @returns {Promise<void>}
 */
async function storageSet(data) {
  return new Promise((resolve, reject) => {
    API.storage.local.set(data, () => {
      if (API.runtime.lastError) {
        reject(new Error(API.runtime.lastError.message));
      } else {
        resolve();
      }
    });
  });
}

/**
 * Handle "loadState" message: retrieve all configuration from storage
 * @param {Object} message - Message from content script
 * @param {Function} sendResponse - Callback to send response
 * @returns {void}
 */
async function handleLoadState(message, sendResponse) {
  try {
    const result = await storageGet([
      STORAGE_KEYS.blacklist,
      STORAGE_KEYS.whitelist,
      STORAGE_KEYS.options
    ]);

    sendResponse({
      success: true,
      data: {
        blacklist: result[STORAGE_KEYS.blacklist] || [],
        whitelist: result[STORAGE_KEYS.whitelist] || [],
        options: result[STORAGE_KEYS.options] || { filterEnabled: true }
      }
    });
  } catch (error) {
    console.error("[Background] loadState failed:", error);
    sendResponse({ success: false, error: error.message });
  }
}

/**
 * Handle "saveState" message: persist complete configuration
 * @param {Object} message - Message containing blacklist, whitelist, options
 * @param {Function} sendResponse - Callback to send response
 * @returns {void}
 */
async function handleSaveState(message, sendResponse) {
  try {
    await storageSet({
      [STORAGE_KEYS.blacklist]: Array.isArray(message.blacklist) ? message.blacklist : [],
      [STORAGE_KEYS.whitelist]: Array.isArray(message.whitelist) ? message.whitelist : [],
      [STORAGE_KEYS.options]: message.options && typeof message.options === "object" ? message.options : {}
    });

    sendResponse({ success: true });
  } catch (error) {
    console.error("[Background] saveState failed:", error);
    sendResponse({ success: false, error: error.message });
  }
}

/**
 * Central message dispatcher for content scripts
 * Extensible for future handlers (popup, panels, etc.)
 */
API.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== "string") {
    console.warn("[Background] Invalid message received");
    sendResponse({ success: false, error: "Invalid message format" });
    return false;
  }

  switch (message.type) {
    case "loadState":
      handleLoadState(message, sendResponse);
      return true;

    case "saveState":
      handleSaveState(message, sendResponse);
      return true;

    default:
      console.warn(`[Background] Unknown message type: "${message.type}"`);
      sendResponse({ success: false, error: "Unknown message type" });
      return false;
  }
});

/**
 * Lifecycle: initialization on install/update
 */
API.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") {
    console.log("[Background] Extension installed");
  } else if (details.reason === "update") {
    console.log("[Background] Extension updated");
  }
});