# Connecting your devices to Home Assistant

The LaceWood app shows whatever Home Assistant knows about. This is the list of
what to add there, in a sensible order. Tick each one off as it shows up in the
app.

The "how" column reflects what was true when this was written. Integrations
change between Home Assistant releases, so if a step does not match what you
see, check that integration's page at <https://www.home-assistant.io/integrations/>.

## Before you start

- [ ] Update Home Assistant to the current release (Settings → System → Updates).
- [ ] Create the rooms you want as **Areas** (Settings → Areas, labels & zones). The app groups devices by Area.
- [ ] Create the levels of the house as **Floors** on the same page: Roof, Attic, Second Floor, Main Floor, Basement, Garage, Front Yard, Driveway, Garden, RV Pad. Outdoor places are floors too. Then edit each Area and pick its Floor. The app's level filter follows this; anything whose Area has no Floor shows under **No level**.
- [ ] Install **HACS** (<https://hacs.xyz>). It is needed for the community integrations in group 3.
- [ ] Create a Home Assistant user for each person who will use the app (Settings → People).

To add an integration: Settings → Devices & services → **Add integration**, then
search for the name in the "Search for" column. After each one, assign its
devices to an Area.

## 1. Built in: sign in and go

| Done | Vendor | Search for | Notes |
|---|---|---|---|
| [ ] | Ring | Ring | Account sign-in with two-factor code. |
| [ ] | Rachio | Rachio | Needs an API key from the Rachio app (Account settings → Get API key). |
| [ ] | Sense | Sense | Account sign-in. Feeds the Energy screen. |
| [ ] | SolarEdge | SolarEdge | Needs a site ID and API key from the SolarEdge monitoring portal (Admin → Site access). Your installer may have to enable API access. |
| [ ] | SmartThings | SmartThings | Samsung account sign-in. |
| [ ] | Kasa | TP-Link Smart Home | Usually discovered automatically on the network. |
| [ ] | iRobot | iRobot Roomba and Braava | Usually discovered automatically; follow the on-screen button-press step. |
| [ ] | Meater | Meater | Meater Cloud account. Probes appear only while in use. |
| [ ] | Modern Forms | Modern Forms | Usually discovered automatically. |
| [ ] | Tractive | Tractive | Account sign-in. |
| [ ] | Ubiquiti UniFi | UniFi Network | Create a local-only user on the UniFi console for Home Assistant. Powers the network panel and "device went offline" alerts. |
| [ ] | Vizio | VIZIO SmartCast | Usually discovered automatically; enter the PIN shown on the TV. |
| [ ] | Whirlpool | Whirlpool Appliances | Account sign-in. |
| [ ] | Whisker | Litter-Robot | Whisker account sign-in. |
| [ ] | Sleep Number | SleepIQ | Sleep Number account sign-in. |
| [ ] | SmartLife | Tuya | Sign in by scanning a QR code with the Smart Life app. |
| [ ] | Govee | Govee lights local | Turn on "LAN Control" for each light in the Govee app first. Lights only. |

## 2. Built in, with something to know first

| Done | Vendor | What to do |
|---|---|---|
| [ ] | Ecobee | Ecobee no longer issues the API keys the "ecobee" integration needs. Use **HomeKit Device** instead: on the thermostat, Menu → Settings → Reset → Disconnect from HomeKit if it is already paired, then add it in Home Assistant with the pairing code on the thermostat screen. This is local and does not need the cloud. |
| [ ] | Aladdin Connect | Search for "Aladdin Connect". This integration has been removed and restored in past releases. If it is missing or will not sign in, the dependable alternative is a **ratgdo** board wired to the opener (about $50, fully local). |
| [ ] | Fing | Search for "Fing". Needs a Fing Agent (Fingbox or Fing Desktop) with the local API turned on. If you already added UniFi Network, that covers most of the same ground. |
| [ ] | Google Home | There is no single "Google Home" integration. Add **Google Cast** for speakers, displays and Chromecasts, and **Google Nest** for Nest thermostats, cameras and doorbells (Nest needs a one-time $5 Google Device Access registration). |

## 3. Community integrations (through HACS)

Open HACS, search for the name, install, restart Home Assistant, then add the
integration as usual.

| Done | Vendor | HACS search | Notes |
|---|---|---|---|
| [ ] | Winix Smart | Winix | Winix account sign-in. |
| [ ] | Sengled Home | Sengled | Sengled's cloud has been unreliable. Zigbee Sengled bulbs can instead be paired straight to Home Assistant if you have a Zigbee USB stick, which removes the cloud entirely. |
| [ ] | Xthings | U-tec (Ultraloq) | Xthings is the company behind Ultraloq locks. If yours are a different Xthings product, tell me which and I will look for the right integration. |

## 4. To be tested

These brands are usually built on the Tuya platform. Try adding the device to
the **Smart Life** app (the same one used for group 1). If it pairs there, it
arrives in Home Assistant through the Tuya integration with no extra work.

| Done | Vendor | Result |
|---|---|---|
| [ ] | Xmcosy | |
| [ ] | Wopet Smart | |

## 5. No known integration

| Vendor | Status |
|---|---|
| Camp Chef | No Home Assistant integration that I know of. It keeps using its own app unless one appears. |

## When something does not show up in the app

- The app hides entities you have hidden or disabled in Home Assistant, and
  each device's diagnostic entities (signal strength, firmware version).
- Devices without an Area appear under **Unassigned** at the bottom.
