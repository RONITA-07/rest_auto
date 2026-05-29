// LastBites POS Integration Simulator Logic

// Application State
const state = {
    currentTime: { hour: 12, minute: 0 }, // Starts at 12:00 PM
    inventory: [
        { id: 'turkey_club', name: 'Turkey Avocado Club', desc: 'Pre-made sandwich, roasted turkey, avocado, sourdough', price: 9.99, initialStock: 12, sold: 4, stock: 8 },
        { id: 'grain_bowl', name: 'Vegan Grain Bowl', desc: 'Quinoa, sweet potato, kale, tahini dressing', price: 11.50, initialStock: 10, sold: 2, stock: 8 },
        { id: 'croissant', name: 'Almond Croissant', desc: 'Twice-baked butter croissant with almond frangipane', price: 4.50, initialStock: 15, sold: 12, stock: 3 },
        { id: 'tuna_roll', name: 'Spicy Tuna Roll', desc: 'Hand-rolled spicy tuna, cucumber, avocado', price: 12.99, initialStock: 8, sold: 5, stock: 3 }
    ],
    rules: [
        { id: 'rule_1', itemId: 'croissant', checkTime: { hour: 15, minute: 0 }, threshold: 2, discountPercent: 60, triggered: false }, // 3:00 PM
        { id: 'rule_2', itemId: 'turkey_club', checkTime: { hour: 16, minute: 0 }, threshold: 4, discountPercent: 50, triggered: false }, // 4:00 PM
        { id: 'rule_3', itemId: 'grain_bowl', checkTime: { hour: 17, minute: 0 }, threshold: 3, discountPercent: 40, triggered: false }, // 5:00 PM
        { id: 'rule_4', itemId: 'tuna_roll', checkTime: { hour: 19, minute: 0 }, threshold: 1, discountPercent: 50, triggered: false }  // 7:00 PM
    ],
    marketplaceListings: []
};

// DOM Elements
const elements = {
    displayTime: document.getElementById('display-time'),
    btnAdvanceHour: document.getElementById('btn-advance-hour'),
    btnAdvance15: document.getElementById('btn-advance-15'),
    btnResetTime: document.getElementById('btn-reset-time'),
    posInventoryList: document.getElementById('pos-inventory-list'),
    rulesList: document.getElementById('rules-list'),
    rulesCount: document.getElementById('rules-count'),
    consoleLogs: document.getElementById('console-logs'),
    btnClearLogs: document.getElementById('btn-clear-logs'),
    marketplaceFeed: document.getElementById('marketplace-feed')
};

// --- Helper Functions ---

// Time Formatting
function formatTime12H(timeObj) {
    const period = timeObj.hour >= 12 ? 'PM' : 'AM';
    let hour12 = timeObj.hour % 12;
    hour12 = hour12 === 0 ? 12 : hour12;
    const minutesStr = timeObj.minute.toString().padStart(2, '0');
    return `${hour12}:${minutesStr} ${period}`;
}

function timeToMinutes(timeObj) {
    return timeObj.hour * 60 + timeObj.minute;
}

// Log Message Streamer
function logMessage(category, text) {
    const now = new Date();
    const timeStr = now.toTimeString().split(' ')[0];
    const logLine = document.createElement('div');
    logLine.className = `log-line ${category}`;
    logLine.innerHTML = `<span class="timestamp">[${timeStr}]</span> ${text}`;
    
    elements.consoleLogs.appendChild(logLine);
    
    // Auto-scroll to bottom
    const consoleWrapper = elements.consoleLogs.parentElement;
    consoleWrapper.scrollTop = consoleWrapper.scrollHeight;
}

// --- Controller Actions ---

// Simulate selling an item on POS
function sellPOSItem(itemId) {
    const item = state.inventory.find(i => i.id === itemId);
    if (!item) return;

    if (item.stock > 0) {
        item.sold += 1;
        item.stock -= 1;
        
        logMessage('pos-sales', `🛒 POS Cashier checkout: Sold 1 <strong>${item.name}</strong>. Stock is now ${item.stock}.`);
        
        // POS sends Order Webhook to LastBites immediately
        triggerPOSWebhook(item, 'sale');
        
        renderPOSInventory();
        syncMarketplaceStock(item);
    } else {
        logMessage('system', `⚠️ Cannot sell <strong>${item.name}</strong> - Out of Stock at POS terminal.`);
    }
}

// Simulate restocking an item on POS
function restockPOSItem(itemId) {
    const item = state.inventory.find(i => i.id === itemId);
    if (!item) return;

    item.stock += 5;
    item.initialStock += 5;
    
    logMessage('pos-sales', `📦 POS System: Restocked 5 units of <strong>${item.name}</strong>. Stock is now ${item.stock}.`);
    
    // Trigger webhook update for inventory restock
    triggerPOSWebhook(item, 'restock');
    
    renderPOSInventory();
    syncMarketplaceStock(item);
}

// Simulate incoming POS Webhook payload to LastBites
function triggerPOSWebhook(item, eventType) {
    const webhookId = 'wh_' + Math.random().toString(36).substr(2, 9);
    
    logMessage('webhook', `📡 Webhook Outgoing [${eventType.toUpperCase()}]: Sending POS update key to LastBites...`);
    
    setTimeout(() => {
        logMessage('webhook', `📥 Webhook Received [${webhookId}]: payload: <code>{ pos_item_id: "${item.id}", current_stock: ${item.stock}, type: "inventory.changed" }</code>`);
        logMessage('sync', `🔄 Sync Database: LastBites inventory cache reconciled for item <strong>${item.id}</strong> -> New Stock: ${item.stock}`);
    }, 450);
}

// Sync listing stock from POS to active Marketplace listing
function syncMarketplaceStock(item) {
    const listing = state.marketplaceListings.find(l => l.itemId === item.id);
    if (!listing) return;

    if (item.stock === 0) {
        // Automatic withdrawal of listing when sold out in store!
        state.marketplaceListings = state.marketplaceListings.filter(l => l.itemId !== item.id);
        logMessage('engine', `🚫 <strong>Auto-Removal Triggered:</strong> "${item.name}" stock is 0. Withdrawing listing from LastBites immediately to prevent double-booking!`);
    } else {
        listing.quantity = item.stock;
        logMessage('sync', `🔄 Marketplace Sync: Updated listing quantity for <strong>${item.name}</strong> to ${listing.quantity}.`);
    }
    renderMarketplace();
}

// Claim a deal as a LastBites Customer
function claimMarketplaceItem(listingId) {
    const listing = state.marketplaceListings.find(l => l.id === listingId);
    if (!listing) return;

    const item = state.inventory.find(i => i.id === listing.itemId);
    if (!item || item.stock <= 0) {
        logMessage('system', `❌ Claim Failed: Item is no longer available.`);
        return;
    }

    // Customer claims on LastBites app
    listing.quantity -= 1;
    item.stock -= 1;
    item.sold += 1;
    
    logMessage('sync', `💚 LastBites Customer App: Claimed 1 <strong>${item.name}</strong> at discounted price of $${listing.discountPrice}!`);
    
    // Sync call back to POS terminal
    logMessage('webhook', `📡 Syncing to POS: Dispatching inventory adjustment payload...`);
    
    setTimeout(() => {
        logMessage('pos-sales', `💼 POS Sync Success: Decremented stock of <strong>${item.name}</strong>. POS Stock: ${item.stock} (Walk-in Cashier terminal matches).`);
        renderPOSInventory();
    }, 500);

    if (listing.quantity <= 0) {
        state.marketplaceListings = state.marketplaceListings.filter(l => l.id !== listingId);
        logMessage('engine', `✅ Listing Sold Out: "${item.name}" marketplace listing completed.`);
    }

    renderMarketplace();
}

// --- Rules Evaluator Engine ---

function checkRulesEngine() {
    const currentMins = timeToMinutes(state.currentTime);
    
    state.rules.forEach(rule => {
        const ruleMins = timeToMinutes(rule.checkTime);
        const item = state.inventory.find(i => i.id === rule.itemId);
        
        // If current simulator time has met/exceeded rule time, and the rule hasn't fired yet
        if (!rule.triggered && currentMins >= ruleMins) {
            rule.triggered = true;
            renderRules();
            
            logMessage('engine', `⚙️ Rule Evaluator [${rule.id}]: Checking stock for <strong>${item.name}</strong> at threshold time (${formatTime12H(rule.checkTime)})...`);
            
            setTimeout(() => {
                if (item.stock > rule.threshold) {
                    // Trigger dynamic listing creation!
                    const discountFactor = (100 - rule.discountPercent) / 100;
                    const discountPrice = (item.price * discountFactor).toFixed(2);
                    
                    const listing = {
                        id: 'list_' + Math.random().toString(36).substr(2, 9),
                        itemId: item.id,
                        name: item.name,
                        originalPrice: item.price.toFixed(2),
                        discountPrice: discountPrice,
                        discountPercent: rule.discountPercent,
                        quantity: item.stock
                    };
                    
                    state.marketplaceListings.push(listing);
                    
                    logMessage('engine', `🚀 <strong>Rule Action Fired:</strong> "${item.name}" stock is ${item.stock} (Threshold: >${rule.threshold}). Automatically posting to Marketplace!`);
                    logMessage('webhook', `📡 API Sync: POSTing to <code>/v1/marketplace/listings</code>...`);
                    
                    setTimeout(() => {
                        logMessage('sync', `🟢 Marketplace Live: Listed ${listing.quantity} units of <strong>${listing.name}</strong> at ${listing.discountPercent}% OFF ($${listing.discountPrice})`);
                        renderMarketplace();
                    }, 400);
                    
                } else {
                    logMessage('engine', `⏭️ Rule Skipped: "${item.name}" stock is ${item.stock} (Threshold: >${rule.threshold}). Not enough surplus to list.`);
                }
            }, 300);
        }
    });
}

// Advance simulator time
function advanceTime(minutes) {
    let newMin = state.currentTime.minute + minutes;
    let newHour = state.currentTime.hour + Math.floor(newMin / 60);
    newMin = newMin % 60;
    newHour = newHour % 24;
    
    state.currentTime.hour = newHour;
    state.currentTime.minute = newMin;
    
    elements.displayTime.innerText = formatTime12H(state.currentTime);
    logMessage('system', `🕒 Time advanced to <strong>${formatTime12H(state.currentTime)}</strong>`);
    
    checkRulesEngine();
}

// Reset Simulator State
function resetSimulator() {
    state.currentTime = { hour: 12, minute: 0 };
    
    state.inventory = [
        { id: 'turkey_club', name: 'Turkey Avocado Club', desc: 'Pre-made sandwich, roasted turkey, avocado, sourdough', price: 9.99, initialStock: 12, sold: 4, stock: 8 },
        { id: 'grain_bowl', name: 'Vegan Grain Bowl', desc: 'Quinoa, sweet potato, kale, tahini dressing', price: 11.50, initialStock: 10, sold: 2, stock: 8 },
        { id: 'croissant', name: 'Almond Croissant', desc: 'Twice-baked butter croissant with almond frangipane', price: 4.50, initialStock: 15, sold: 12, stock: 3 },
        { id: 'tuna_roll', name: 'Spicy Tuna Roll', desc: 'Hand-rolled spicy tuna, cucumber, avocado', price: 12.99, initialStock: 8, sold: 5, stock: 3 }
    ];
    
    state.rules.forEach(r => r.triggered = false);
    state.marketplaceListings = [];
    
    elements.displayTime.innerText = formatTime12H(state.currentTime);
    elements.consoleLogs.innerHTML = '';
    
    logMessage('system', '🔄 Simulator state reset to initial values.');
    
    renderPOSInventory();
    renderRules();
    renderMarketplace();
}

// --- Rendering functions ---

// Render POS Inventory Section
function renderPOSInventory() {
    elements.posInventoryList.innerHTML = state.inventory.map(item => {
        let stockClass = 'stock-num';
        let stockDisplay = item.stock;
        
        if (item.stock === 0) {
            stockClass += ' stock-empty';
            stockDisplay = 'SOLD OUT';
        } else if (item.stock <= 3) {
            stockClass += ' stock-low';
        }
        
        return `
            <tr>
                <td>
                    <div class="item-meta">
                        <span class="item-name">${item.name}</span>
                        <span class="item-price">$${item.price.toFixed(2)}</span>
                    </div>
                </td>
                <td class="stock-num">${item.initialStock}</td>
                <td class="stock-num">${item.sold}</td>
                <td class="${stockClass}">${stockDisplay}</td>
                <td>
                    <div class="actions-cell">
                        <button class="btn btn-secondary btn-sm" onclick="sellPOSItem('${item.id}')" ${item.stock === 0 ? 'disabled' : ''}>+ Sell 1</button>
                        <button class="btn btn-secondary btn-sm" onclick="restockPOSItem('${item.id}')">🔄 Restock</button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

// Render Rule Cards
function renderRules() {
    elements.rulesCount.innerText = `${state.rules.length} Rules`;
    
    elements.rulesList.innerHTML = state.rules.map(rule => {
        const item = state.inventory.find(i => i.id === rule.itemId);
        const checkTimeStr = formatTime12H(rule.checkTime);
        const statusClass = rule.triggered ? 'status-triggered' : 'status-pending';
        const statusText = rule.triggered ? 'Active / Synchronized' : 'Monitoring Target';
        
        return `
            <div class="rule-card">
                <div class="rule-top">
                    <span class="rule-target">${item.name}</span>
                    <span class="rule-time">🕒 Check at ${checkTimeStr}</span>
                </div>
                <div class="rule-bottom">
                    <span>Threshold: Stock > ${rule.threshold}</span>
                    <span>Discount: <strong style="color:var(--color-primary)">${rule.discountPercent}%</strong></span>
                </div>
                <div style="margin-top: 4px; display:flex; justify-content: space-between; align-items:center;">
                    <span class="rule-status ${statusClass}">${statusText}</span>
                </div>
            </div>
        `;
    }).join('');
}

// Render Marketplace Consumer feed
function renderMarketplace() {
    if (state.marketplaceListings.length === 0) {
        elements.marketplaceFeed.innerHTML = `
            <div class="empty-marketplace">
                <span class="empty-icon">🍽️</span>
                <p>No active surplus listings. Advance the time or trigger rules to push stock onto the marketplace.</p>
            </div>
        `;
        return;
    }

    elements.marketplaceFeed.innerHTML = state.marketplaceListings.map(listing => {
        const item = state.inventory.find(i => i.id === listing.itemId);
        return `
            <div class="marketplace-item" id="${listing.id}">
                <div class="marketplace-badge">${listing.discountPercent}% OFF</div>
                <div class="mkt-title-row">
                    <span class="mkt-name">${listing.name}</span>
                    <span class="mkt-desc">${item ? item.desc : ''}</span>
                </div>
                <div class="price-row">
                    <span class="original-price">$${listing.originalPrice}</span>
                    <span class="discount-price">$${listing.discountPrice}</span>
                </div>
                <div class="mkt-footer">
                    <span class="qty-badge">Stock Remaining: <span class="qty-number">${listing.quantity}</span></span>
                    <button class="btn btn-primary btn-sm" onclick="claimMarketplaceItem('${listing.id}')">Claim Deal</button>
                </div>
            </div>
        `;
    }).join('');
}

// --- Event Listeners ---

elements.btnAdvanceHour.addEventListener('click', () => advanceTime(60));
elements.btnAdvance15.addEventListener('click', () => advanceTime(15));
elements.btnResetTime.addEventListener('click', resetSimulator);
elements.btnClearLogs.addEventListener('click', () => {
    elements.consoleLogs.innerHTML = '';
    logMessage('system', 'Console cleared.');
});

// --- Initialize App ---
function init() {
    elements.displayTime.innerText = formatTime12H(state.currentTime);
    logMessage('system', '⚡ LastBites POS Sync Simulator Initialized.');
    logMessage('system', '🔄 POS status: Square, Clover, Toast webhooks listening in Sandbox Mode.');
    
    renderPOSInventory();
    renderRules();
    renderMarketplace();
}

window.onload = init;
