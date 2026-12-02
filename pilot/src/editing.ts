import { createEditable } from 'emdash';

export interface RecipeEditInput {
  editMode: boolean;
  entryId: string;
  title: string;
  notes: string;
}

export interface RecipeEditSurface {
  titleRef: string | null;
  showNotesSection: boolean;
  notesText: string;
  showNotesForm: boolean;
  notesFormValue: string;
  notesInlineRef: null;
  marksIngredients: false;
  marksSteps: false;
  marksPhoto: false;
  draftEntryId: string | null;
}

// Notes stay plain text. EmDash's inline control saves a text field without line breaks, so notes use a form.
export const recipeEditSurface = ({ editMode, entryId, notes }: RecipeEditInput): RecipeEditSurface => {
  const titleRef = editMode ? (createEditable('recipes', entryId).title['data-emdash-ref'] ?? null) : null;
  const notesText = notes;
  return {
    titleRef,
    showNotesSection: !editMode && notesText.trim().length > 0,
    notesText,
    showNotesForm: editMode,
    notesFormValue: notesText,
    notesInlineRef: null,
    marksIngredients: false,
    marksSteps: false,
    marksPhoto: false,
    draftEntryId: editMode ? entryId : null,
  };
};
