import {
  $getRoot,
  CLEAR_HISTORY_COMMAND,
} from "lexical";
import { useLayoutEffect, useRef } from "react";
import {
  useLexicalComposerContext,
} from "@lexical/react/LexicalComposerContext";
import setSubtext from "../utils/setSubtext";
import { applyAllHighlights } from "../utils/highlight";


export default ({
  initialText,
  instanceId,
}: {
  initialText: string,
  instanceId: number,
}) => {
  const [editor] = useLexicalComposerContext();
  const currentInstanceIdRef = useRef<number>(0);

  useLayoutEffect(() => {
    if (currentInstanceIdRef.current !== instanceId) {
      editor.update(() => {
        const root = $getRoot();
        setSubtext(root, initialText);
        editor.dispatchCommand(CLEAR_HISTORY_COMMAND, undefined);
        root.getFirstChild()?.selectStart();
        editor.focus();
      }, { discrete: true });

      currentInstanceIdRef.current = instanceId;
    }

    /*
      OnChangePlugin's update listener is registered too late to fire for
      this initial commit, and it also bails when the previous state was
      empty. Apply highlights here, still inside the layout effect, so they
      land in the same frame as the content.

      This must also happen when the text is already set: React's
      StrictMode runs this effect twice in development, and in between
      Lexical rebuilds the DOM, so the first run's highlight ranges point
      at text nodes that are gone.
    */
    applyAllHighlights();
  }, [editor, initialText, instanceId]);

  return null;
};
