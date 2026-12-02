// Cancela do estacionamento: abre por GATE_OPEN_MS quando a API chama GET /open.
#include <ESP8266WiFi.h>
#include <ESP8266mDNS.h>
#include <ESP8266WebServer.h>
#include <Servo.h>

Servo microServo;

const char* ssid = "Galaxy A115641";
const char* password = "...";
const char* hostname = "meu-esp";

// Servo SG90 que levanta a cancela.
const byte pinoServo = D7;
const int anguloFechada = 180;
const int anguloAberta = 0;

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

void applyGate() {
  microServo.write(gateOpen ? anguloAberta : anguloFechada);
}

void openGate() {
  gateOpen = true;
  gateCloseAt = millis() + GATE_OPEN_MS;   // agenda o fechamento, não bloqueia
  applyGate();
  sendWithCORS(200, "text/plain", "OK");
}

void setup() {
  microServo.attach(pinoServo);
  applyGate();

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
    applyGate();
  }
  server.handleClient();
  MDNS.update();
}
