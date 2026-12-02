import { RichTextDocumentValidator } from "../document"
import {
  validateColorEntry,
  validateCommentEntry,
  validateDocumentInfo,
  validateFontEntry,
  validateListEntry,
  validatePageSetup,
  validateStyleEntry,
  validateTypography,
  validatePropertyEntry,
  validateVariableEntry,
  validateViewSettings,
} from "./document"
import { validateSection } from "./section"

export const RTF_DOCUMENT_VALIDATOR: RichTextDocumentValidator = {
  validateDocumentInfo,
  validatePageSetup,
  validateViewSettings,
  validateTypography,
  validateVariableEntry,
  validatePropertyEntry,
  validateColorEntry,
  validateFontEntry,
  validateStyleEntry,
  validateListEntry,
  validateCommentEntry,
  validateSection,
}
