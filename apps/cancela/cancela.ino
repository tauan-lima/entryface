// Cancela do estacionamento: abre por GATE_OPEN_MS quando a API chama GET /open.
#include <ESP8266WiFi.h>
#include <ESP8266mDNS.h>
#include <ESP8266WebServer.h>

const char* ssid = "Galaxy A115641";
const char* password = "...";
const char* hostname = "meu-esp";
const byte ledClose = D2;
const byte ledOpen  = D5;

// Tempo com a cancela levantada: o bastante para o carro passar.
const unsigned long GATE_OPEN_MS = 10000;

bool gateOpen = false;
unsigned long gateCloseAt = 0;

ESP8266WebServer server(80);

void sendWithCORS(int code, const char* type, const String& body) {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  server.sendHeader("Access-Control-Allow-Headers", "Content-Type");
  server.send(code, type, body);
}

void handleOptions() {
  sendWithCORS(200, "text/plain", "OK");
}

void applyLeds() {
  digitalWrite(ledOpen,  gateOpen ? HIGH : LOW);
  digitalWrite(ledClose, gateOpen ? LOW  : HIGH);
}

void openGate() {
  gateOpen = true;
  gateCloseAt = millis() + GATE_OPEN_MS;   // agenda o fechamento, não bloqueia
  applyLeds();
  sendWithCORS(200, "text/plain", "OK");
}

void setup() {
  pinMode(ledClose, OUTPUT);
  pinMode(ledOpen,  OUTPUT);
  applyLeds();

  Serial.begin(115200);
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) { delay(500); Serial.print("."); }
  Serial.println();
  Serial.print("IP: "); Serial.println(WiFi.localIP());

  if (MDNS.begin(hostname)) {
    MDNS.addService("http", "tcp", 80);
    Serial.println("mDNS ok");
  }

  server.on("/",     HTTP_GET,     [](){ sendWithCORS(200, "text/plain", "Cancela online. Use /open"); });
  server.on("/open", HTTP_GET,     openGate);
  server.on("/open", HTTP_OPTIONS, handleOptions);
  server.onNotFound([](){ sendWithCORS(404, "text/plain", "Comando nao reconhecido"); });

  server.begin();
  Serial.println("HTTP iniciado");
}

void loop() {
  // Subtração em vez de comparação direta: continua certa quando millis() dá a volta (~49 dias).
  if (gateOpen && (long)(millis() - gateCloseAt) >= 0) {
    gateOpen = false;
    applyLeds();
  }
  server.handleClient();
  MDNS.update();
}
