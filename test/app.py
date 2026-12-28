"""Runs the add-on in a real Thunderbird: python test/app.py <thunderbird binary> <xpi>
Needs: pip install marionette_driver. All mail in the test profile is made up."""
import os, shutil, subprocess, sys, tempfile, time
from email.message import EmailMessage
from email.utils import formatdate
from marionette_driver.marionette import Marionette

BINARY, XPI = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2])
CODE = os.environ.get("STILL_WAITING_CODE")
ME, JONAS, PRIYA = "mara@studio.example", "jonas@weberbau.example", "priya@example.com"
profile = tempfile.mkdtemp(prefix="still-waiting-")
mail = os.path.join(profile, "Mail", "studio")
os.makedirs(mail); os.makedirs(os.path.join(profile, "Mail", "Local Folders")); os.makedirs(os.path.join(profile, "extensions"))
if os.environ.get("CONTROL") != "1":
    shutil.copy(XPI, os.path.join(profile, "extensions", "still-waiting@sparkfarm.xpi"))


def box(name, mails):
    with open(os.path.join(mail, name), "wb") as f:
        for i, (sender, to, subject, ago, body) in enumerate(mails):
            m = EmailMessage()
            when = time.time() - ago * 86400
            m["From"], m["To"], m["Subject"], m["Date"], m["Message-ID"] = sender, to, subject, formatdate(when), f"<{name}{i}@studio.example>"
            m.set_content(body)
            f.write(b"From - " + time.asctime(time.gmtime(when)).encode() + b"\nX-Mozilla-Status: 0001\nX-Mozilla-Status2: 00000000\n" + m.as_bytes() + b"\n\n")


box("Sent", [(ME, JONAS, "Offer", 5, "Can you confirm?"), (ME, PRIYA, "Site visit", 6, "When?"), (ME, JONAS, "Old sample", 48, "Any news?")])
box("Inbox", [(PRIYA, ME, "Re: Site visit", 5.5, "Tuesday."), (JONAS, ME, "Colour", 10, "Which colour did we agree on?")])
box("Drafts", []); box("Trash", [])
s, i = "mail.server.server", "mail.identity.id1."
prefs = {
    "mail.accountmanager.accounts": "account1,account2", "mail.accountmanager.defaultaccount": "account1", "mail.accountmanager.localfoldersserver": "server2",
    "mail.account.account1.server": "server1", "mail.account.account1.identities": "id1", "mail.account.account2.server": "server2",
    s + "1.type": "pop3", s + "1.hostname": "127.0.0.1", s + "1.userName": "mara", s + "1.name": ME, s + "1.directory-rel": "[ProfD]Mail/studio",
    s + "1.check_new_mail": False, s + "1.login_at_startup": False, s + "1.storeContractID": "@mozilla.org/msgstore/berkeleystore;1",
    s + "2.type": "none", s + "2.hostname": "Local Folders", s + "2.userName": "nobody", s + "2.name": "Local Folders", s + "2.directory-rel": "[ProfD]Mail/Local Folders",
    i + "fullName": "Mara Voss", i + "useremail": ME, i + "valid": True, i + "smtpServer": "smtp1",
    i + "fcc_folder": "mailbox://mara@127.0.0.1/Sent", i + "draft_folder": "mailbox://mara@127.0.0.1/Drafts",
    "mail.smtpservers": "smtp1", "mail.smtpserver.smtp1.hostname": "127.0.0.1", "mail.smtpserver.smtp1.port": 2525,
    "extensions.autoDisableScopes": 0, "extensions.enabledScopes": 15, "xpinstall.signatures.required": False,
    "mail.shell.checkDefaultClient": False, "mail.spotlight.firstRunDone": True, "mail.provider.suppress_dialog_on_startup": True, "app.update.enabled": False,
    "datareporting.policy.dataSubmissionEnabled": False, "mail.rights.version": 1, "mailnews.start_page_override.mstone": "ignore",
}
CONTROL = os.environ.get("CONTROL") == "1"
if not CONTROL:
    # On a Mac, Thunderbird reads the system address book and macOS asks the person for access.
    # Nobody can answer on a test machine. -1 is how Thunderbird itself marks an address book as removed.
    prefs["ldap_2.servers.osx.dirType"] = -1
lit = lambda v: str(v).lower() if isinstance(v, bool) else str(v) if isinstance(v, int) else '"' + v + '"'
with open(os.path.join(profile, "user.js"), "w") as f:
    f.writelines(f'user_pref("{k}", {lit(v)});\n' for k, v in prefs.items())

app = proc = None
failed = 0


def start():
    env = dict(os.environ, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS="1")
    proc = subprocess.Popen([BINARY, "-profile", profile, "-no-remote", "-marionette", "-remote-allow-system-access"] + (["-headless"] if os.environ.get("HEADLESS") == "1" else []), env=env)
    m = Marionette(host="127.0.0.1", port=2828, socket_timeout=90)
    for _ in range(90):
        try:
            m.start_session(); break
        except Exception:
            time.sleep(1)
    m.timeout.script = 60; m.set_context("chrome")
    time.sleep(6)
    return proc, m


def diagnose(why):
    """Saves what the screen and the process looked like when Thunderbird stopped answering."""
    out = os.environ.get("DIAG_DIR")
    if not out or not proc:
        return
    os.makedirs(out, exist_ok=True)
    print("diagnose:", why, flush=True)
    if sys.platform == "darwin":
        subprocess.run(["screencapture", "-x", os.path.join(out, "screen.png")], timeout=30)
        subprocess.run(["sample", str(proc.pid), "5", "-file", os.path.join(out, "sample.txt")], timeout=90)
    for name in ("ps.txt",):
        with open(os.path.join(out, name), "w") as f:
            subprocess.run(["ps", "aux"], stdout=f, timeout=30)


def chrome(js):
    return app.execute_async_script("const done=arguments[arguments.length-1];(async()=>{" + js + "})().then(r=>done(r??null),e=>done('ERR '+e))")


def page(js, *args):
    try:
        return run_in_page(js, *args)
    except Exception as e:
        diagnose(f"{type(e).__name__} in page: {js[:60]}")
        raise


def run_in_page(js, *args):
    return app.execute_async_script("""const [src,args,done]=arguments;
const b=[...Services.wm.getMostRecentWindow('mail:3pane').document.querySelectorAll('browser')].find(b=>b.currentURI?.spec.endsWith('src/page.html'));
if(!b) return done('NO PAGE');
b.browsingContext.currentWindowGlobal.getActor('MarionetteCommands').executeScript(src,args,{sandboxName:null,async:false}).then(r=>done(r??null),e=>done('ERR '+e))""", script_args=[js, list(args)])


def check(name, got, want):
    global failed
    failed += got != want
    print("ok  " if got == want else "FAIL", name, "" if got == want else f"got {got!r}, want {want!r}", flush=True)


count = "return document.getElementById('n-waiting').textContent"
toast = "return document.getElementById('toast').textContent"
FOLDERS = "const {MailServices}=ChromeUtils.importESModule('resource:///modules/MailServices.sys.mjs');const all=MailServices.accounts.allFolders.filter(f=>f.server.type=='pop3');"


def unlock(code):
    page("document.getElementById('unlock').click()"); time.sleep(1)
    page("document.querySelector('#dlg input').value=arguments[0];document.getElementById('dlg').close('ok')", code); time.sleep(1)
    return page(toast)


proc, app = start()
print(chrome("return Services.appinfo.OS+' '+Services.appinfo.version"), flush=True)
print("tabs", chrome("return [...document.querySelectorAll('browser')].map(b=>b.currentURI?.spec+' '+b.remoteType+' '+b.docShellIsActive)"), "windows", chrome("return [...Services.wm.getEnumerator(null)].map(w=>w.location.href)"), flush=True)
chrome(FOLDERS + "const w=Services.wm.getMostRecentWindow('mail:3pane');for(const f of all) try{f.updateFolder(w.msgWindow)}catch(e){}"); time.sleep(6)
if CONTROL:
    # The same Thunderbird without the add-on: does it stop as well?
    try:
        chrome("const w=Services.wm.getMostRecentWindow('mail:3pane');" + FOLDERS + "w.document.getElementById('tabmail').currentAbout3Pane.displayFolder(all.find(f=>f.name=='Inbox').URI)"); time.sleep(20)
        print("control: Thunderbird without the add-on still answers", chrome("return document.title"), flush=True)
    except Exception as e:
        diagnose("control " + type(e).__name__)
        print("control: Thunderbird without the add-on stopped too", flush=True)
    proc.kill()
    sys.exit(0)
check("page opens after install", page("return document.title"), "Still Waiting")
page("document.getElementById('refresh').click()"); time.sleep(5)
check("one mail waits for an answer", page(count), "1")
check("one person waits for me", page("return document.getElementById('n-owed').textContent"), "1")
page("document.querySelector('.acts button').click()"); time.sleep(6)
check("reminder window", chrome("const w=Services.wm.getMostRecentWindow('msgcompose');return !!w&&/did you have a chance/.test(w.document.getElementById('messageEditor').contentDocument.body.innerText)"), True)
chrome("for(const w of [...Services.wm.getEnumerator('msgcompose')]){w.gMsgCompose.bodyModified=false;w.gContentChanged=false;w.close()}"); time.sleep(1)
check("wrong code", unlock("SW-WRONG"), "This code is not right. Copy it again from the file.")
if CODE:
    check("right code", unlock(CODE), "Pro is unlocked. Thank you.")
    page("const r=document.getElementById('range');r.value='365';r.dispatchEvent(new Event('change'))"); time.sleep(2)
    check("one year back", page(count), "2")
    page("document.getElementById('all').click()"); time.sleep(1); page("document.getElementById('drafts').click()"); time.sleep(1); page("document.getElementById('dlg').close('ok')"); time.sleep(20)
    check("drafts saved", page(toast + "|| ''") in ("2 drafts saved", "") and chrome(FOLDERS + "return all.find(f=>f.name=='Drafts').getTotalMessages(false)"), 2)
proc.terminate()
proc.wait(60); time.sleep(4)
proc, app = start()
chrome("const b=[...document.querySelectorAll('#spacesToolbar button')].find(b=>/still_waiting/.test(b.id));b?.click()"); time.sleep(8)
check("button after a restart", page("return document.title"), "Still Waiting")
check("lists after a restart", page(count), "2" if CODE else "1")
if CODE:
    check("still unlocked", page("return document.getElementById('unlock').hidden"), True)
proc.terminate(); proc.wait(60)
shutil.rmtree(profile, ignore_errors=True)
sys.exit(1 if failed else 0)
