// Read by Excalidraw when it loads, so this module is imported before it. Without it, fonts come from another site.
(window as { EXCALIDRAW_ASSET_PATH?: string }).EXCALIDRAW_ASSET_PATH = `${location.origin}/excalidraw/`;
