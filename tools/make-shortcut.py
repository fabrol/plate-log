# Builds the unsigned "Plate Log" iPhone shortcut. Sign it on a Mac before shipping it as src/plate-log.shortcut:
#   python3 tools/make-shortcut.py && shortcuts sign --mode anyone --input "Plate Log.unsigned.shortcut" --output src/plate-log.shortcut
# One shortcut for everyone: when it's added, Shortcuts asks for the person's Plate Log link (an import question).
#   menu "Log food":  Take a photo -> Take Photo -> Convert to JPEG -> POST to <link>/api/snap -> notification
#                     Describe it  -> Ask for Input (type or dictate) -> POST the words to <link>/api/describe -> notification
import os, plistlib, sys, uuid

outdir = sys.argv[1] if len(sys.argv) > 1 else "."
u = lambda: str(uuid.uuid4()).upper()

def ref(uid, name):
    return {"Value": {"OutputUUID": uid, "Type": "ActionOutput", "OutputName": name}, "WFSerializationType": "WFTextTokenAttachment"}
def text_with(uid, name, after=""):
    return {"Value": {"string": "￼" + after, "attachmentsByRange": {"{0, 1}": {"OutputUUID": uid, "Type": "ActionOutput", "OutputName": name}}},
            "WFSerializationType": "WFTextTokenString"}
def act(ident, **params):
    return {"WFWorkflowActionIdentifier": "is.workflow.actions." + ident, "WFWorkflowActionParameters": params}

link, menu, photo, jpeg, up1, ask, up2 = (u() for _ in range(7))
def post(uid, path, var):
    # "<link>/api/..."; the server accepts the link with or without its trailing slash.
    return act("downloadurl", UUID=uid, WFURL=text_with(link, "Text", "/" + path), WFHTTPMethod="POST", WFHTTPBodyType="File", WFRequestVariable=var, ShowHeaders=False)
def notify(uid):
    return act("notification", WFNotificationActionTitle="Plate Log", WFNotificationActionBody=text_with(uid, "Contents of URL"), WFNotificationActionSound=False)

PHOTO, DESCRIBE = "Take a photo", "Describe it"
actions = [
    act("gettext", UUID=link, WFTextActionText=""),  # filled in by the import question
    act("choosefrommenu", GroupingIdentifier=menu, WFControlFlowMode=0, WFMenuPrompt="Log food", WFMenuItems=[PHOTO, DESCRIBE]),
    act("choosefrommenu", GroupingIdentifier=menu, WFControlFlowMode=1, WFMenuItemTitle=PHOTO),
    act("takephoto", UUID=photo, WFCameraCaptureShowPreview=True, WFPhotoCount=1, WFCameraCaptureDevice="Back"),
    act("image.convert", UUID=jpeg, WFInput=ref(photo, "Photo"), WFImageFormat="JPEG", WFImageCompressionQuality=0.8, WFImagePreserveMetadata=False),
    post(up1, "api/snap", ref(jpeg, "Converted Image")),
    notify(up1),
    act("choosefrommenu", GroupingIdentifier=menu, WFControlFlowMode=1, WFMenuItemTitle=DESCRIBE),
    act("ask", UUID=ask, WFAskActionPrompt="What did you eat?", WFInputType="Text", WFAllowsMultilineText=True),
    post(up2, "api/describe", ref(ask, "Provided Input")),
    notify(up2),
    act("choosefrommenu", GroupingIdentifier=menu, WFControlFlowMode=2, UUID=u()),
]
wf = {"WFWorkflowClientVersion": "2607.0.2", "WFWorkflowMinimumClientVersion": 900, "WFWorkflowMinimumClientVersionString": "900",
      "WFWorkflowIcon": {"WFWorkflowIconStartColor": 4282601983, "WFWorkflowIconGlyphNumber": 59511},
      "WFWorkflowImportQuestions": [{"ActionIndex": 0, "Category": "Parameter", "ParameterKey": "WFTextActionText", "DefaultValue": "",
                                     "Text": "Paste your Plate Log link. In the app, open settings and tap Copy your link."}],
      "WFWorkflowInputContentItemClasses": [], "WFWorkflowOutputContentItemClasses": [],
      "WFWorkflowTypes": [], "WFQuickActionSurfaces": [], "WFWorkflowHasShortcutInputVariables": False, "WFWorkflowActions": actions}
path = os.path.join(outdir, "Plate Log.unsigned.shortcut")
with open(path, "wb") as f:
    plistlib.dump(wf, f, fmt=plistlib.FMT_BINARY)
print("wrote", path)
