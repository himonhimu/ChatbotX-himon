"use server"

import {
  matchPanelDistrict,
  orderPanelShopService,
  type PanelDistrict,
  type PanelOrder,
  type PanelOrderItem,
  type PanelProduct,
  type PanelVariant,
  type PlacedPanelOrder,
  placedOrderService,
} from "@chatbotx.io/business"
import { ChatbotXException } from "@chatbotx.io/business/errors"
import { getChildLogger } from "@chatbotx.io/logger"
import { workspaceIdrequestParams } from "@/features/common/schema"
import { workspaceActionClient } from "@/lib/safe-action"
import {
  customerOrdersRequest,
  loadOrderFormRequest,
  type OrderFormData,
  type PlacePanelOrderResult,
  panelOrderRequest,
  panelProductRequest,
  placePanelOrderRequest,
  searchPanelProductsRequest,
} from "../schema"

const log = getChildLogger("order-panel")

// Every action here is for any member of the workspace: whoever may answer a
// chat may place that customer's order. The panel itself is only ever reached
// through the link a Super Admin saved in Settings.
const client = workspaceActionClient.bindArgsSchemas(workspaceIdrequestParams)

const isNotConfigured = (error: unknown) =>
  error instanceof ChatbotXException && error.code === "orderPanelNotConfigured"

/** What the "Place order" form needs to open for one chat. */
export const loadOrderFormAction = client
  .inputSchema(loadOrderFormRequest)
  .action(
    async ({
      parsedInput,
      bindArgsParsedInputs: [workspaceId],
    }): Promise<OrderFormData> => {
      if (!(await orderPanelShopService.isConfigured(workspaceId))) {
        return {
          configured: false,
          phones: [],
          districts: [],
          placed: [],
          suggestion: null,
        }
      }
      const [chat, placed, districts] = await Promise.all([
        orderPanelShopService.readConversation({
          workspaceId,
          conversationId: parsedInput.conversationId,
        }),
        placedOrderService.listForConversation({
          workspaceId,
          conversationId: parsedInput.conversationId,
        }),
        orderPanelShopService
          .listDistricts(workspaceId)
          .catch((error): PanelDistrict[] => {
            log.warn({ err: error, workspaceId }, "Could not load districts")
            return []
          }),
      ])
      const { details } = chat
      return {
        configured: true,
        phones: chat.phones,
        districts,
        placed,
        suggestion: details && {
          name: details.name,
          address: details.address,
          districtId:
            matchPanelDistrict(details.district, districts)?.districtId ?? null,
          deliveryCharge: details.deliveryCharge,
          request: details.request,
        },
      }
    },
  )

/** The orders already placed from one chat, for its "Place order" button. */
export const loadPlacedOrdersAction = client
  .inputSchema(loadOrderFormRequest)
  .action(
    async ({
      parsedInput,
      bindArgsParsedInputs: [workspaceId],
    }): Promise<PlacedPanelOrder[]> =>
      await placedOrderService.listForConversation({
        workspaceId,
        conversationId: parsedInput.conversationId,
      }),
  )

export const searchPanelProductsAction = client
  .inputSchema(searchPanelProductsRequest)
  .action(
    async ({
      parsedInput,
      bindArgsParsedInputs: [workspaceId],
    }): Promise<PanelProduct[]> =>
      await orderPanelShopService.searchProducts(
        workspaceId,
        parsedInput.search,
      ),
  )

export const loadPanelVariantsAction = client
  .inputSchema(panelProductRequest)
  .action(
    async ({
      parsedInput,
      bindArgsParsedInputs: [workspaceId],
    }): Promise<PanelVariant[]> =>
      await orderPanelShopService.listVariants(
        workspaceId,
        parsedInput.productId,
      ),
  )

export const loadCustomerOrdersAction = client
  .inputSchema(customerOrdersRequest)
  .action(
    async ({
      parsedInput,
      bindArgsParsedInputs: [workspaceId],
    }): Promise<PanelOrder[]> =>
      await orderPanelShopService.listCustomerOrders(
        workspaceId,
        parsedInput.phone,
      ),
  )

export const loadPanelOrderItemsAction = client
  .inputSchema(panelOrderRequest)
  .action(
    async ({
      parsedInput,
      bindArgsParsedInputs: [workspaceId],
    }): Promise<PanelOrderItem[]> =>
      await orderPanelShopService.listOrderItems(
        workspaceId,
        parsedInput.orderId,
      ),
  )

/** Places the order in the workspace's order panel. */
export const placePanelOrderAction = client
  .inputSchema(placePanelOrderRequest)
  .action(
    async ({
      ctx,
      parsedInput,
      bindArgsParsedInputs: [workspaceId],
    }): Promise<PlacePanelOrderResult> => {
      try {
        return await orderPanelShopService.placeOrder({
          workspaceId,
          actorUserId: ctx.user.id,
          ...parsedInput,
        })
      } catch (error) {
        if (isNotConfigured(error)) {
          return { error: "notConfigured" }
        }
        if (error instanceof ChatbotXException) {
          return error.code === "orderPanelRejected"
            ? { error: "rejected", message: error.message }
            : { error: "invalid" }
        }
        log.error({ err: error, workspaceId }, "Placing a panel order failed")
        return { error: "failed" }
      }
    },
  )
