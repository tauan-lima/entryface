#include <ESP8266WiFi.h>
#include <ESP8266mDNS.h>
#include <ESP8266WebServer.h>

const char* ssid = "Galaxy A115641";
const char* password = "...";
const char* hostname = "meu-esp";
const byte ledClose = D2;
const byte ledOpen  = D5;

bool catracaState = false;
unsigned long catracaUntil = 0;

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

void passagem() {
  catracaState = true;
  catracaUntil = millis() + 4000;          // agenda, não bloqueia
  applyLeds();                              
  sendWithCORS(200, "text/plain", "OK");
}

void applyLeds() {
  digitalWrite(ledOpen,  catracaState ? HIGH : LOW);
  digitalWrite(ledClose, catracaState ? LOW  : HIGH);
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

  server.on("/",     HTTP_GET,     [](){ sendWithCORS(200, "text/plain", "ESP online. Use /open"); });
  server.on("/open", HTTP_GET,     passagem);
  server.on("/open", HTTP_OPTIONS, handleOptions);
  server.onNotFound([](){ sendWithCORS(404, "text/plain", "Comando nao reconhecido"); });

  server.begin();
  Serial.println("HTTP iniciado");
}

void loop() {
  if (catracaState && millis() >= catracaUntil) {
    catracaState = false;
    applyLeds();
  }
  server.handleClient();
  MDNS.update();
}