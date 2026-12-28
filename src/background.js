const PAGE = "src/page.html";
const SPACE = "still_waiting";

async function setUpSpace() {
  const title = messenger.i18n.getMessage("name");
  const button = { title, defaultIcons: "icons/icon.svg" };
  const [existing] = await messenger.spaces.query({ name: SPACE, isSelfOwned: true });
  if (existing) await messenger.spaces.update(existing.id, PAGE, button);
  else await messenger.spaces.create(SPACE, PAGE, button);
}
const ready = setUpSpace();
async function open() {
  await ready;
  const [space] = await messenger.spaces.query({ name: SPACE, isSelfOwned: true });
  if (space) await messenger.spaces.open(space.id);
  else await messenger.tabs.create({ url: PAGE });
}
// Thunderbird forgets the button when it closes. This listener starts the script again at the next launch.
messenger.runtime.onStartup.addListener(() => ready);
messenger.action.onClicked.addListener(open);
messenger.runtime.onInstalled.addListener(({ reason }) => { if (reason === "install") ready.then(open); });
