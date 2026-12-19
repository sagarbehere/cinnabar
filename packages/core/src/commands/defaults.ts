// The default commands and keymap (docs/spec/commands.md → Default keymap, [CMD-07]): each area's module, added
// in the order the palette lists them (R-155).
import { addDataCommands } from './data';
import { addFlagCommands } from './flags';
import { addKindCommands } from './kind';
import { addLinkCommands } from './links';
import { CommandRegistry } from './registry';
import { addHistoryCommands } from './history';
import { stays, ui, uiCommand, type Add } from './kit';
import { addJumpKeys, addListCommands, addPaneCommands, addSelectionKeys, addTreeKeys } from './navigation';
import { addPropertyCommands } from './properties';
import { addSettingsCommands } from './settings';
import { addTagCommands } from './tags';
import {
  addCompleteAndMoveCommands,
  addDateAndTagCommands,
  addNotesAndDeleteCommands,
  addPinAndDragCommands,
  addStructureCommands,
} from './tasks';
import { addNewTaskCommands, addRenameCommand } from './task-entry';
import { addPropertyValueCommands } from './property-values';
import { addRepeatCommands } from './repeats';
import { addTrashAndHelp } from './trash';
import { addViewCommands } from './views';
import { addGroupCommands } from './groups';

export function createDefaultRegistry(): CommandRegistry {
  const r = new CommandRegistry();
  // [CMD-31] A command that can't run without arguments can't be offered in the palette.
  const add: Add = (c) => r.register(c);

  add(
    stays(
      uiCommand('palette.open', 'Command palette / quick find', [{ keys: 'Mod+K' }], (ctx) => ui(ctx).openPalette()),
    ),
  );
  addNewTaskCommands(add);
  addSelectionKeys(add);
  addRenameCommand(add);
  addPaneCommands(add);
  addStructureCommands(add);
  addTreeKeys(add);
  addCompleteAndMoveCommands(add);
  addDateAndTagCommands(add);
  addRepeatCommands(add); // [CMD-58]
  addPropertyValueCommands(add);
  addNotesAndDeleteCommands(add);
  addListCommands(add);
  addFlagCommands(add); // [CMD-18] [CMD-52] Inbox and Someday (ADR 151)
  addKindCommands(add); // [CMD-63] a task or a reminder (ADR 260)
  addLinkCommands(add); // [CMD-64] a task's address (ADR 250 decision 18)
  addJumpKeys(add);
  addViewCommands(add); // [VIEW-05]
  addGroupCommands(add); // [CMD-62]
  addPinAndDragCommands(add);
  addTagCommands(add);
  addSettingsCommands(add);
  addDataCommands(add);
  addHistoryCommands(add);
  addTrashAndHelp(add);
  addPropertyCommands(add);
  return r;
}
