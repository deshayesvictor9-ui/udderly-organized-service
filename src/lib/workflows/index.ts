import { registerWorkflows } from "@lovable.dev/workflows-sdk";
import { indexationPdf, indexationDocument } from "./indexation-pdf";
import { passageRelais, supervisionRelais } from "./supervision-relais";
export default registerWorkflows({ workflows: [indexationPdf, indexationDocument, supervisionRelais], triggers: [passageRelais] });
