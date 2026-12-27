"use server"

import { conversationService } from "@chatbotx.io/business"
import { leadStages } from "@chatbotx.io/database/partials"
import { zodBigintAsString } from "@chatbotx.io/utils"
import z from "zod"
import { workspaceActionClient } from "@/lib/safe-action"

export const setLeadStageAction = workspaceActionClient
  .bindArgsSchemas([zodBigintAsString(), zodBigintAsString()])
  .inputSchema(z.object({ leadStage: z.enum(leadStages) }))
  .action(async (props) => {
    const {
      bindArgsParsedInputs: [workspaceId, id],
      parsedInput: { leadStage },
    } = props

    await conversationService.setLeadStage({ workspaceId, id, leadStage })
  })
