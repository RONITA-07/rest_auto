# LastBites POS Integration: Architecture & Production Prompt

This document provides a comprehensive blueprint for integrating the LastBites platform directly with standard restaurant Point-of-Sale (POS) systems (like Toast, Square, and Clover). It contains the technical system architecture and a production-grade AI prompt to generate the microservices, webhook receivers, and sync engines.

---

## 1. System Architecture

The core philosophy of the LastBites POS integration is **zero-friction automation**. The kitchen staff should operate their POS terminals normally (billing, voiding, closing orders) while LastBites monitors inventory in the background and automatically creates/updates discount listings based on pre-defined restaurant rules.

### High-Level Architecture Diagram
```mermaid
graph TD
    POS[Restaurant POS System: Toast/Square/Clover] -->|1. Live Transaction Webhooks| API_GW[LastBites API Gateway]
    API_GW -->|2. Event Router| Webhook_Rec[POS Webhook Receiver Microservice]
    Webhook_Rec -->|3. Record Transaction & Update Cache| DB[(LastBites DB / Redis Cache)]
    
    Cron[Cron Scheduler / Serverless Worker] -->|4. Trigger Rule Evaluator| Rule_Eng[Dynamic Inventory Rule Engine]
    DB -->|Read Current Inventory & Config| Rule_Eng
    
    Rule_Eng -->|5. Identify Surplus Items| MKTP_Sync[Marketplace Listing Sync Service]
    MKTP_Sync -->|6. Auto-Create Discounted Listings| Active_Mktp[LastBites Public Marketplace API]
    
    Active_Mktp -->|7. Push Notification / Web Update| Consumers[LastBites Consumer App]
```

### Key Integration Points
1. **OAuth 2.0 Flow**: Restaurants link their POS accounts (e.g., "Connect with Toast") through our onboarding dashboard. LastBites stores their access token securely.
2. **Catalog Mapping**: The restaurant maps POS Menu Item IDs (e.g., `toast_pos_item_89712`) to LastBites Marketplace Categories and Item types.
3. **Real-time Inventory Reconciliation**:
   - We maintain a cache of current stock for items configured for auto-listing.
   - When a sale happens at the POS, a `transaction.created` or `order.completed` webhook is sent to LastBites, and stock is decremented.
   - If stock falls to zero, we immediately auto-remove the listing from the LastBites marketplace to avoid double-selling.
4. **Rule Engine Evaluator**:
   - Run hourly (or on webhook triggers).
   - If `CurrentTime > TargetHour` AND `CurrentStock > TargetThreshold`:
     - Calculate Discounted Price: `Price * (100 - DiscountPercent)`.
     - Push to Marketplace: Post a new listing with the available stock as the quantity.

---

## 2. Production-Ready Developer Prompt

Use the following detailed prompt with an advanced AI model to generate the complete backend implementation code.

```text
You are an expert Backend Engineer specializing in Node.js, TypeScript, PostgreSQL, and Third-Party API integrations (specifically Square, Clover, and Toast). 

Design and implement a production-grade microservice for "LastBites" that handles Point-of-Sale (POS) integration, automated inventory synchronization, and dynamic surplus-item marketplace listing.

### System Specifications & Requirements

1. **Tech Stack & Libraries**:
   - Language: TypeScript
   - Runtime: Node.js (Express.js or NestJS framework)
   - Database: PostgreSQL with Prisma ORM
   - Task Scheduler: BullMQ (Redis-backed) or node-cron for background jobs
   - HTTP Client: Axios (with retry interceptors)

2. **Database Schema (Prisma Format)**:
   Define schemas for:
   - `RestaurantPOSConfig`: Stores connection tokens, POS type (Toast, Square, Clover), and sync settings.
   - `POSItemMapping`: Maps POS item/SKU IDs to LastBites inventory definitions.
   - `SmartMenuRule`: Stores threshold rules (e.g., "At 16:00, if stock of 'Tuna Salad' > 3, push remaining to LastBites at 50% discount").
   - `MarketplaceListing`: Tracks active/expired marketplace listings synced from POS.
   - `POSEventLog`: Audit logs for webhook transactions and background rule evaluations.

3. **API Controllers & Handlers**:
   - `POST /webhooks/pos/:provider`: Dynamic webhook handler that validates signatures (e.g., Square-Signature or Clover-Signature headers) and updates stock levels based on sales events.
   - `POST /api/pos/config`: Set up authentication tokens and mapping configurations.
   - `POST /api/pos/rules`: Create or edit threshold rules.

4. **Webhook Processing Engine**:
   - Must handle events: `order.created`, `order.completed`, `inventory.updated`.
   - Process events asynchronously using a worker queue to avoid blocking POS webhook responses (must return HTTP 200 within 2 seconds).
   - Deduplicate incoming webhook messages using idempotency keys.

5. **Rule Engine & Scheduler (The Core Logic)**:
   - Run a worker check every 15 minutes.
   - Scan all active `SmartMenuRule` entries.
   - Check if current system time (in restaurant's local timezone) matches or exceeds the rule's `checkTime` and the listing hasn't been created yet for today.
   - Fetch current stock level from the database/POS. If stock is greater than `thresholdQuantity`, calculate `discountPrice` and call the internal Marketplace API to create the active listing.
   - Automatically end/remove listing if a POS webhook reports that stock has dropped to zero or if the restaurant's operating hours end.

6. **Error Handling & Resilience**:
   - Log all sync activities.
   - Implement exponential backoff for POS API requests when fetching live inventory details.
   - Alerting hook: If a POS token expires, flag the configuration as inactive and trigger an notification callback.

Provide clean, modular, and well-typed code, including:
- Prisma schema file
- Express/NestJS routers and service layers
- POS Webhook Validation middleware
- Background Rule Engine checker logic
- Unit tests using Jest verifying rule evaluation and webhook processing.
```

---

## 3. Real-World Feasibility Analysis

Can this actually work? **Yes, it is highly feasible and active in modern food-tech.** Here is how the three major players handle this:

| POS System | Webhook / Real-Time Inventory Support | Dynamic Listing Integration | API Access Difficulty |
| :--- | :--- | :--- | :--- |
| **Square** | **Excellent**: Webhooks for `inventory.count.updated` and `order.updated` trigger instantly on checkout. | Fully automated. Can poll and update stock counts dynamically. | Developer-friendly, self-service OAuth sandbox setup. |
| **Clover** | **Very Good**: Webhooks for `merchant.orders` and inventory tracking. REST API allows full inventory syncing. | Fully automated using Clover REST API. | Requires developer registration and sandbox approval, OAuth flow. |
| **Toast** | **Enterprise Grade**: Real-time webhook configuration for Orders and Kitchen Status. | Highly automated, but Toast API keys require developer account whitelist. | Requires Toast Partner Program approval for production access. |

### Architectural Best Practices to Make It Bulletproof:
- **Rate-Limiting Protection**: Restaurants do huge volume during peak hours. Webhook receivers must queue events immediately (e.g., using RabbitMQ/Redis) instead of executing DB writes inline.
- **Race Condition Prevention**: If a customer on LastBites tries to buy an item at the exact moment a walk-in POS customer buys it, the POS transaction must win. Integrate a real-time POS check before final checkout on LastBites, or maintain a strict buffer (e.g., always keep 1 item reserved in-store).
- **Idempotent Webhooks**: POS platforms often send duplicate webhook notifications. Always track processed event IDs in Redis to prevent double-deducting stock.
