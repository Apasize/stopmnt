"""
La radio LoRaWAN du pont : clé USB Dragino LA66 (EU868, LoRaWAN 1.0.3, classe A), pilotée en commandes AT.
"""
import fcntl, glob, re, time
import serial


class Absente(Exception):
    pass


class Radio:
    def __init__(self, trace=lambda *_: None):
        ports = glob.glob("/dev/serial/by-id/*CP210*") or glob.glob("/dev/ttyUSB*")
        if not ports:
            raise Absente("clé radio LA66 non branchée")
        self.trace = trace
        self.p = serial.Serial(ports[0], 9600, timeout=.2)
        for _ in range(100):                       # un seul programme à la fois sur la clé
            try:
                fcntl.flock(self.p, fcntl.LOCK_EX | fcntl.LOCK_NB); break
            except BlockingIOError:
                time.sleep(.2)
        else:
            raise Absente("clé radio occupée par un autre envoi")

    def fermer(self):
        self.p.close()

    def lire(self, fin, delai):
        """Lit jusqu'à un des mots attendus. Rend (mot trouvé ou None, lignes lues)."""
        t, lignes = time.time() + delai, []
        while time.time() < t:
            l = self.p.readline().decode(errors="replace").strip()
            if l:
                lignes.append(l)
                for m in fin:
                    if m in l:
                        return m, lignes
        return None, lignes

    def at(self, c, fin=("OK", "AT_"), delai=2):
        self.p.reset_input_buffer(); self.p.write((c + "\r\n").encode())
        return self.lire(fin, delai)

    def inscrite(self):
        _, l = self.at("AT+NJS=?"); return "1" in l

    def rejoindre(self):
        """Inscription OTAA. La première émission après une pause échoue parfois (txTimeout) : la clé recommence seule."""
        if self.inscrite():
            return True
        for essai in range(3):
            self.at("ATZ" if essai else "AT+JOIN", fin=("JOINED", "OK"), delai=3)
            m, _ = self.lire(("JOINED",), 25)
            if m or self.inscrite():
                self.at("AT+ADR=0"); self.at("AT+DR=5")   # SF7 : la passerelle est dans la pièce
                return True
        return False

    def envoyer(self, port, octets, confirme=False):
        """Rend {'emis', 'accuse', 'descente': (port, octets) ou None}."""
        for essai in range(5):
            m, l = self.at(f"AT+SENDB={int(confirme)},{port},{len(octets)},{octets.hex()}", ("txDone", "txTimeout", "AT_"), 5)
            if m == "txDone":
                break
            if m == "AT_" and any("BUSY" in x for x in l):      # encore en réception, ou figée : on attend, puis on la relance
                self.lire((), 2)
                if essai >= 2:
                    self.at("ATZ", ("JOINED",), 15); self.at("AT+ADR=0"); self.at("AT+DR=5")
            if m == "AT_" and any("NO_NET" in x for x in l):
                if not self.rejoindre():
                    return {"emis": False, "accuse": False, "descente": None}
            time.sleep(.8)
        else:
            return {"emis": False, "accuse": False, "descente": None}
        # Classe A : le pont n'écoute que deux courtes fenêtres après chaque émission
        recu = False; fin = time.time() + 4
        fenetres = 0
        while time.time() < fin and fenetres < 2:
            m, _ = self.lire(("rxDone", "rxTimeout"), 2.5)
            if m == "rxDone":
                recu = True; break
            fenetres += m == "rxTimeout"
        descente = rssi = None
        if recu:
            _, l = self.lire(("Rssi=",), 1)
            x = re.search(r"Rssi=\s*(-?\d+)", " ".join(l)); rssi = int(x[1]) if x else None   # puissance de l'accusé, mesurée par la clé
            if any("RECVB" in x for x in l) or self.lire(("RECVB",), .4)[0]:
                _, l = self.at("AT+RECVB=?")
                for x in l:
                    m = re.match(r"^(\d+):\s*([0-9a-fA-F ]+)$", x)
                    if m:
                        descente = int(m[1]), bytes.fromhex(m[2].replace(" ", ""))
        return {"emis": True, "accuse": recu, "descente": descente, "rssi": rssi}
