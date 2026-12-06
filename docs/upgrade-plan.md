# Home infrastructure upgrade plan

Written 2026-11-28, reordered 2026-11-29 so that everything that costs nothing
comes first. Sources: the homelab notes (`homelab-network-context_1.md`, the
copy with the ThinkServer migration plan) and what Home Assistant itself
reported.

## What this plan does

**Part A, no spending:** stabilise Home Assistant, protect the rack with the
two UPSes you own, isolate the smart-home devices on the current USG, and get both
ThinkServers ready.

**Part B, purchases in order of value:**

1. About $150: Home Assistant moves to a VM. This is the fix for the
   out-of-memory crashes.
2. About $150 plus drives: the RD630 gets its permanent storage and RAM, and
   services move off the `.205` laptop.
3. Backup server on the RD340.
4. Dream Machine replaces the USG and Cloud Key. Largest cost, least urgent.

## Where things stand

| Thing | Today | Problem |
|---|---|---|
| Home Assistant | Yellow (CM4, 4 GB RAM), `192.168.1.212`, 559 devices, 2,292 entities | Core was killed for running out of memory six times on 2026-11-28. No room to add devices. |
| Web apps and databases | Laptop `brainsweb` at `192.168.1.205`: Traefik, Connecvita, Zestow, TQC, Afuraffair, Paperclip, Pi-hole, SQL Server, LaceWood web on 8090 | Aging laptop, single point of failure, no backups. |
| Gateway | USG behind the Q1000K (double NAT), controller on Cloud Key Gen2 Plus | USG is slow and end of life. |
| Wi-Fi | "IOT" (61 clients) and "Brain's Brain" (38) are both on the Default network. "IOT24Only" (2.4 GHz only, added for Matter and other devices that fail to join a dual-band name) is on Default too | The IOT names are cosmetic. Nothing is isolated. |
| Power | Rack on a bare power strip | Any blip hard-cuts everything. |
| RD630 | 2× Xeon E5-2640 (24 threads), 32 GB ECC, VT-d on, MegaRAID 9260-8i, no drives | Not in service. |
| RD340 | Specs not yet read | Not in service. |

## Target

```
Internet ── Q1000K ── gateway (USG now, Dream Machine later) ── switches ── APs
                          │
   ┌──────────────────────┼─────────────────────────────┐
 Default (VLAN 1)     IoT (new VLAN)              Management (new VLAN)
 192.168.1.0/24       192.168.20.0/22             192.168.10.0/24
 PCs, phones,         smart-home devices,         Proxmox UI, server BMCs,
 servers, Plex        "IOT" and "IOT24Only"       switches, APs
                      Wi-Fi
```

Bambu Labs (VLAN 2) stays as it is. The VLAN numbers and subnets for IoT and
Management are suggestions; pick any that are free.

### RD630: Proxmox VE

| Guest | Type | vCPU | RAM | Disk | Address | Purpose |
|---|---|---|---|---|---|---|
| `haos` | VM | 4 | 8 GB | 64 GB | `192.168.1.212` plus a second NIC on IoT | Home Assistant OS |
| `docker` | VM (Ubuntu 24.04) | 6 | 8 GB | 100 GB | takes over `192.168.1.205` at cut-over | Traefik and all the app containers |
| `db` | VM (Ubuntu 24.04) | 4 | 8 GB | 100 GB | new static address | SQL Server 2022 and Postgres |
| `pihole` | LXC | 1 | 1 GB | 8 GB | new static address | Primary DNS |
| TrueNAS | VM, optional | 2 | 8 GB | HBA passed through | | Only if you want NAS shares. Skip it otherwise and let Proxmox own the ZFS pool. |

The four core guests need 25 GB and Proxmox with ZFS wants 6 to 8 more. The
32 GB installed is enough for Home Assistant alone, and tight for everything.

### RD340: Proxmox Backup Server

Nightly backups of every RD630 guest, plus a second Pi-hole so DNS survives
the RD630 being down.

---

# Part A: No spending

## A1. Stabilise Home Assistant on the Yellow

- [ ] Stop the Studio Code Server add-on when not using it.
- [ ] Add the **System Monitor** integration and enable the memory sensors. Watch for a day to see what climbs.
- [ ] On the Plex server (`cauleyplex`, 192.168.1.143, Ubuntu with Samba): add a `HABackups` share limited to its own `habackup` user, pointing at a `Backups/HomeAssistant` folder on the media disk.
- [ ] Settings → System → Storage → Add network storage: usage Backup, server `192.168.1.143`, protocol Samba/Windows (CIFS), share `HABackups`.
- [ ] Settings → System → Backups: turn on automatic backups with that share as a location. Save the backup encryption key somewhere other than Home Assistant; a restore needs it.
- [ ] Trim memory use:
  - Devices that arrive twice (through SmartThings and through their own integration) only need one path. Disable the duplicate.
  - Disable integrations you do not use day to day.
  - Settings → System → Repairs and Logs: fix anything that is retrying in a loop.
- [ ] Add new integrations one at a time, checking memory after each. If free memory falls below about 500 MB, stop until Part B step 1.

## A2. Power and housekeeping

- [ ] Move both UPSes to the rack. The 3D printers have power-loss recovery and do not need one; put them on a surge protector.
  - BX1500M: the two ThinkServers and the Plex server. Its USB cable goes to the RD630 for clean shutdown.
  - 1000 VA: the network gear (Q1000K, USG, switch, Cloud Key), the Yellow, and the laptop until it is retired in B2. This load is small, so internet and Wi-Fi stay up for a long outage.
  - The laptop's battery is dead, so the UPS is its only protection, and it runs SQL Server. If the 1000 VA has a USB data port, connect it to the laptop and set up NUT there so it shuts down cleanly on low battery.
  - Read the real load off each display once everything is plugged in.
- [ ] Rotate the DuckDNS token and the Google OAuth credentials (both were shared by accident).
- [ ] Finish the open items from the homelab notes: DuckDNS cron, DMZ reservation on the Q1000K, `iptables-persistent` on the laptop.
- [ ] Remove the UDP 53 port forward unless something outside the house really uses it. It exposes Pi-hole to the internet as an open resolver.
- [ ] Once Pi-hole's local DNS overrides are confirmed on every device, delete the Windows hosts-file entries.

## A3. Isolate the smart-home devices, on the USG

The USG can do this today. The networks and Wi-Fi settings carry over to a
Dream Machine later through the UniFi backup; the firewall rules are worth
re-checking after that move.

- [ ] UniFi → Settings → Networks: create **IoT** (VLAN 20, `192.168.20.0/22`, which is `192.168.20.1` to `192.168.23.254`, about 1,020 addresses; DHCP on, DNS set to Pi-hole) and **Management** (VLAN 10, `192.168.10.0/24`). The /22 leaves room for many more Wi-Fi Matter switches and plugs; resizing later would make every device renew its address.
- [ ] Firewall rules, LAN In, in this order:
  1. Allow established and related.
  2. Allow Default → IoT.
  3. Allow IoT → Pi-hole (`192.168.1.205`) on port 53.
  4. Drop IoT → all private address ranges.
- [ ] Turn on **Multicast DNS** for Default and IoT so phones can still cast and find devices.
- [ ] Give Home Assistant a foot in the IoT network. Matter, HomeKit and Kasa discovery do not work reliably through a router:
  - Set the Yellow's switch port to carry Default untagged and IoT tagged.
  - In Home Assistant: Settings → System → Network, add a VLAN interface for VLAN 20 on the Ethernet port. If the page does not offer it, the Terminal add-on can: `ha network vlan end0 20 --ipv4-method auto`. (The Terminal add-on needs a password or key saved in its configuration before it will start.)
- [ ] IPv6 for Matter. Matter runs over IPv6 inside the IoT network, using link-local addresses and the prefixes Thread border routers announce. It does not need IPv6 from the internet provider, so leave the IoT network's IPv6 setting in UniFi off unless there is another reason for it. What must hold:
  - Home Assistant's VLAN 20 interface has IPv6 set to Automatic (not Disabled).
  - The Matter Server add-on is set to use the VLAN 20 interface as its primary interface, since link-local addresses only work on the interface the devices are on.
  - On the IOT and IOT24Only Wi-Fi names, multicast and broadcast filtering stays off and client isolation stays off, so router announcements and mDNS get through.
  - If IPv6 is ever turned on for this network in UniFi, repeat the four firewall rules under LAN In for IPv6. The IPv4 rules do not cover it.
- [ ] Test with "IOT24Only" first: point that Wi-Fi at the IoT network. It carries only a few devices, including a Matter plug (Basement Hallway Plug 1) and a Matter light (Brian's Office Light), so it is the trial run. Confirm Home Assistant still controls both. If not, point it back at Default.
- [ ] Point the "IOT" Wi-Fi at the IoT network. All 61 clients move at once and get new addresses.
- [ ] For new Matter switches and plugs, prefer the Thread version where a product offers both. Thread devices take no IP address and no Wi-Fi airtime; each AP's 2.4 GHz radio is comfortable with roughly 30 to 50 clients. This needs a Thread border router that Home Assistant can use, which arrives with the Thread radio in B1. Until then, buy the Wi-Fi versions.
- [ ] Keep "IOT24Only" as the name new 2.4 GHz-only and Matter devices join. Devices locked to an AP in UniFi keep their lock; the lock is by device, not by network.
- [ ] Fix what was pinned by address: integrations added by IP (Kasa, Vizio, Samsung TV, Denon and similar) need the new addresses or a reconfigure.
- [ ] Snapmaker U1 (currently `192.168.1.23`, Wi-Fi MAC `40:d9:5a:7d:96:9c`, no DHCP reservation yet): its address is written into three places, and the print trouble alerts stop silently if it changes. Once the printer has its new address, give it a DHCP reservation and update:
  - `homeassistant/packages/snapmaker_u1.yaml`: the `resource:` URL and the `clickAction` link. Copy the file to `/config/packages/` on Home Assistant and reload. If the printer lands on the IoT network, Home Assistant must still reach it on port 7125 (Moonraker).
  - `scripts/Restore-SnapmakerSsh.ps1`: the `$PrinterHost` default.
  - `~/.ssh/config` on both computers: the `HostName` under `Host snapmaker u1`. The first connection to the new address asks to accept the host key again.
- [ ] Move the smart devices that are on "Brain's Brain" over to "IOT", a few at a time.
- [ ] Wired smart-home gear (Hue bridge, SmartThings hub): set those switch ports to the IoT network.
- [ ] Move switches and APs to Management last, one at a time, confirming each comes back.

Back-out: point the "IOT" and "IOT24Only" Wi-Fi names back at Default. One setting each.

## A4. Get the ThinkServers ready

- [ ] RD630: clear the phantom-drive alert on the 9260 (WebBIOS → Configuration Wizard → New Configuration).
- [ ] RD630: give the BMC a fixed address on Management and a new password. Set delayed power-on.
- [ ] RD630: confirm caddy count, backplane type (3.5" or 2.5") and cable type. This decides what to order in Part B.
- [ ] RD340: put a monitor on it and read the CPUs, RAM and storage controller.
- [ ] Optional: try bridge mode on the Q1000K to remove the double NAT. Quantum Fiber's requirements vary by area, so check theirs first and be ready to switch back.

## A5. Proxmox trial run on the spare drives

The RD630 has no drives of its own. Spare drives on hand:

| Drive | Made | Use |
|---|---|---|
| WD Blue 6 TB (WD60EZRZ), SATA | 2016 | Trial-run boot drive now. Backup storage on the RD340 later, if healthy. |
| Seagate Desktop 5 TB (ST5000DM000), SATA | 2015 | Shingled (SMR): slow sustained writes, poor fit for ZFS. Fine as a second backup target. |
| WD Green 3 TB (WD30EZRX), SATA | 2012 | Oldest SATA drive. Scratch space or a second trial drive only. |
| WD Caviar SE 320 GB (WD3200JB), IDE | 2005 | Not usable. The servers have no IDE connector. |

All three SATA drives are 10 to 14 years old and of unknown health. None of
them should hold the only copy of anything.

- [ ] Check each drive for old data you want to keep. Installing wipes it.
- [ ] Put the 6 TB in a caddy, create it as a single-drive volume on the 9260, install Proxmox VE on it (ext4, not ZFS).
- [ ] Health-check all three from the Proxmox shell: `smartctl -a -d megaraid,N /dev/sda` (N is the drive's slot number). Look at reallocated, pending and uncorrectable sector counts; anything above zero means don't rely on that drive. Then run a long test: `smartctl -t long -d megaraid,N /dev/sda` (10 to 12 hours for the 6 TB).
- [ ] Make the bridge VLAN-aware.
- [ ] Connect the BX1500M's USB cable to the RD630 and set up NUT for clean shutdown on low battery. Test it by pulling the plug. The Plex server, and the RD340 once it is in service, read the same UPS over the network as NUT clients.
- [ ] Build the `docker` VM and stand up a copy of one app (Zestow) to prove the deployment works.

Treat this install as disposable. Part B step 2 reinstalls on proper storage.
Do not put Home Assistant or any real data on it. Nothing later depends on
this step.

---

# Part B: Purchases, in order of value

## B1. Home Assistant to a VM (about $150)

**Buy:** 2× SATA SSD, 500 GB (about $80 to $100 for the pair), and a PoE
network Zigbee coordinator such as the SMLIGHT SLZB-06 (about $35 to $50).

The SSDs go on the existing 9260 as a hardware RAID 1 for now. That avoids
buying the HBA yet. The controller has no battery, so set its write cache to
write-through and keep the UPS shutdown working.

The 32 GB already installed is plenty for this step.

Do the move in a quiet hour. The house is without automations for about 30
minutes.

- [ ] Install Proxmox VE on the SSD mirror (replacing the trial install if there was one). VLAN-aware bridge, NUT.
- [ ] Mount the Zigbee coordinator on the main floor, central and high, on a PoE port set to the IoT network.
- [ ] Create the `haos` VM from the official Home Assistant OS Proxmox image (UEFI, q35, 4 vCPU, 8 GB, 64 GB), with one NIC on Default and one tagged for IoT.
- [ ] On the Yellow: take a full backup and download it. Then shut the Yellow down.
- [ ] Give the VM the Yellow's address (`192.168.1.212`) with a DHCP reservation for its MAC. Everything that points at Home Assistant keeps working, including the LaceWood app (`homeassistant.local:8123`).
- [ ] Boot the VM and choose **Restore from backup** on the first screen.
- [ ] Zigbee: Settings → Devices & services → Zigbee Home Automation → Configure → **Migrate radio**, and point it at the new coordinator. Devices keep their pairing.
- [ ] Check: Zigbee devices respond, Matter devices respond, SmartThings, UniFi and Ring are loaded, the LaceWood app connects.
- [ ] Schedule Proxmox backups of the VM to somewhere other than the SSD mirror (the Plex box or a USB drive) until B3.
- [ ] Add the **Alexa Devices** integration (Settings → Devices & services → Add integration) for Echo announcements. It restarted Home Assistant every time on the Yellow on 2026-11-29, so it waits for the VM's 8 GB. Check that each Echo gets a speak and an announce notify entity.

Back-out: shut down the VM and power the Yellow back on. If the Zigbee radio
was already migrated, migrate it back the same way. Keep the Yellow untouched
for two weeks before repurposing it.

### Z-Wave radio (optional, about $70 to $100)

Do this once the VM has run cleanly for a week, and only if the SmartThings
hub has enough Z-Wave devices to be worth moving (check the Type column at
my.smartthings.com/advanced → Devices).

**Buy:** Home Assistant Connect ZWA-2 (about $70) and a USB extension cable.
Only if devices upstairs turn out unreliable, add a PoE ESP32 board for it
(about $25, see Nabu Casa's "portable Z-Wave" instructions) and move it to
the main floor beside the Zigbee coordinator.

Placement: the rack is in the basement, in the middle of the house, so USB is
the starting point. Do not leave the radio inside the rack: the metal and the
servers' USB 3 ports both cut the range. Run the extension cable (up to about
5 m) and mount the radio as high as possible, near the basement ceiling, in
open air and away from ducts and the electrical panel. The Z-Wave and Zigbee
radios use different frequencies and do not interfere.

- [ ] USB: plug it into the RD630 and pass the USB device through to the `haos` VM (Proxmox → VM → Hardware → Add → USB device, by vendor/device ID). PoE: put it on an IoT-network port instead; no passthrough needed.
- [ ] Add the Z-Wave integration in Home Assistant. Save the security keys it generates somewhere outside Home Assistant.
- [ ] Move devices one at a time: exclude from SmartThings (hub → Z-Wave utilities → Z-Wave exclusion), then include in Home Assistant. Mains-powered devices nearest the radio first, battery devices and locks last.
- [ ] Pair locks close to the radio, with S2 security, using the code printed on the lock.

### Thread radio (about $30 to $50)

Do this once the VM has run cleanly for a week, and before buying Thread
devices in quantity. Checked on 2026-11-29: the network has five Thread border
routers on three separate Thread networks (SmartThings hub, two Echos, the
Samsung fridge), but Home Assistant holds no Thread credentials and has no
border router of its own. Today a Thread device could only reach Home
Assistant by pairing through SmartThings or Alexa and being shared over
Matter. A dedicated radio lets Home Assistant own its Thread network and pair
devices directly.

**Buy:** Home Assistant Connect ZBT-2 (about $50) or ZBT-1 (about $30), and a
USB extension cable. It runs Thread only; Zigbee stays on the network
coordinator from the main B1 step.

Placement: as for the Z-Wave radio, on an extension cable out of the rack,
high and in open air. Thread and Zigbee share the 2.4 GHz band, so keep this
radio at least a metre from the Zigbee coordinator and from Wi-Fi APs.

- [ ] Plug it into the RD630 and pass the USB device through to the `haos` VM (by vendor/device ID).
- [ ] Home Assistant should discover it and offer to set it up for Thread; accept. This installs the OpenThread Border Router add-on. Give the VM 1 GB more memory if it runs tight.
- [ ] Settings → Devices & services → Thread: confirm the new network is listed and marked as preferred.
- [ ] On the phone, in the Home Assistant app: Settings → Companion app → Troubleshooting → sync Thread credentials, so the phone can put new devices on this network during pairing.
- [ ] Pair one Thread Matter device and confirm it works with the SmartThings hub unplugged.
- [ ] Mains-powered Thread devices extend the mesh. Add those nearest the radio first, battery devices after.

## B2. Permanent storage, RAM, and moving off the laptop (about $150 plus drives)

**Buy:** LSI 9207-8i or 9211-8i in IT mode with cable ($40 to $60), 32 GB DDR3
ECC RDIMM matching the installed sticks (about $80), 2 to 4× NAS HDD, caddies
if needed.

- [ ] Back up the `haos` VM, swap the 9260 for the HBA, reinstall Proxmox on a ZFS mirror of the same SSDs, restore the VM. About an hour of Home Assistant downtime.
- [ ] HDDs become a second pool (mirror or RAIDZ1) for bulk data and local backups.
- [ ] Create the `pihole` LXC and the `docker` and `db` VMs.
- [ ] Move one app first (Zestow) to the `docker` VM and its database to the `db` VM. Run it for a week.
- [ ] Move the rest one at a time: Connecvita, TQC, Afuraffair, Paperclip, the Fluidd proxy, LaceWood web.
- [ ] Move Pi-hole to its LXC and hand out the new DNS address by DHCP.
- [ ] Cut-over: either give the `docker` VM the `.205` address, or change the port forwards to its new one. Update `deploy/` in this repo if the address changes.

## B3. Backup server on the RD340 (possibly free)

If the 6 TB and 5 TB spares pass their health checks in A5, use them here
instead of buying drives: the 6 TB as the backup datastore, the 5 TB as a
second copy. Old drives are acceptable for backups because the originals live
on the RD630; replace either one at the first SMART warning.

- [ ] Install Proxmox Backup Server, schedule nightly backups of all guests. Restore one guest as a test.
- [ ] Second Pi-hole on the RD340. Hand out both DNS servers by DHCP.
- [ ] Retire the laptop.

## B4. Dream Machine (largest cost)

**Buy:** a rack model with a drive bay (Dream Machine Pro, SE or Pro Max),
because the Cloud Key is recording the Protect cameras, plus a
surveillance-rated drive.

- [ ] Before the swap: export a UniFi Network backup from the Cloud Key, and screenshot the port forwards, firewall rules and DHCP reservations.
- [ ] Swap day: Dream Machine takes the USG's place behind the Q1000K. Restore the Network backup so switches, APs, Wi-Fi names, networks and reservations carry over.
- [ ] Re-create the port forwards: 80 and 443 to the Docker host, 32400 to `192.168.1.143`.
- [ ] Re-check the IoT rules from A3. The Dream Machine uses firewall zones; put IoT in its own zone with the same four rules.
- [ ] Move the cameras to Protect on the Dream Machine. Recorded footage does not move, so leave the Cloud Key powered until the old footage no longer matters.
- [ ] In Home Assistant, re-point the UniFi Network and UniFi Protect integrations to the Dream Machine's address. Use a local-only account, as before.

Back-out: put the USG back. The Cloud Key still has its configuration until
you wipe it.

---

## Shopping list, in buying order

| Step | Item | Rough cost |
|---|---|---|
| B1 | 2× SATA SSD, 500 GB | $80 to $100 |
| B1 | PoE network Zigbee coordinator | $35 to $50 |
| B1 | Z-Wave radio (optional) and USB extension cable; PoE board only if upstairs range is poor | $75 to $100 |
| B1 | Thread radio (Home Assistant Connect ZBT-2 or ZBT-1) and USB extension cable | $30 to $50 |
| B2 | LSI 9207-8i or 9211-8i, IT mode, plus cable | $40 to $60 |
| B2 | 32 GB DDR3 ECC RDIMM | about $80 |
| B2 | 2 to 4× NAS HDD | depends on size |
| B2 | Drive caddies | if needed |
| B3 | Drives for the RD340 | none if the 6 TB and 5 TB spares test healthy |
| B4 | Dream Machine Pro, SE or Pro Max, plus a drive | check current price |

Prices are from memory; check before ordering.

## Still to decide or confirm

- Whether the three spare SATA drives pass their health checks (A5).
- RD340 specs (A4).
- Which Home Assistant integration was eating memory (A1). Moving to 8 GB hides the problem; it is still worth finding.
- How many SmartThings devices are Z-Wave, and so whether the Z-Wave radio is worth buying (B1).
- Whether to run TrueNAS at all.
- Which Dream Machine model. The Pro is enough for this network unless the internet plan is faster than about 3 Gbps.
- How many cameras record to the Cloud Key, and how long the footage needs to be kept. That sets the drive size for the Dream Machine.
