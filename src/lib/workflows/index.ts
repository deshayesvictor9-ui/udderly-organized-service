import { registerWorkflows } from "@lovable.dev/workflows-sdk";
import { indexationPdf, indexationDocument } from "./indexation-pdf";
export default registerWorkflows({ workflows: [indexationPdf, indexationDocument] });
