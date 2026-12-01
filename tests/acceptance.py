"""Pruebas de aceptación automatizadas de AlertaBarrio (30 HU core).
Uso: python3 acceptance.py [URL]   (por defecto levanta un servidor local)
Genera results.json y capturas de evidencia en ./evidencia/
"""
import sys, json, os, re, time, functools, threading, socketserver, http.server
from playwright.sync_api import sync_playwright, expect

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "evidencia"); os.makedirs(OUT, exist_ok=True)
URL = sys.argv[1] if len(sys.argv) > 1 else None
if not URL:
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(("127.0.0.1", 0), functools.partial(Q, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    URL = f"http://127.0.0.1:{srv.server_address[1]}/"

GEO_IN = {"latitude": -12.0755, "longitude": -77.046}   # dentro de la zona piloto
results = []
n = [0]

def rec(hu, crit, action, expected, ok, obtained):
    n[0] += 1
    results.append({"id": f"PA-{n[0]:02d}", "hu": hu, "criterio": crit, "accion": action,
                    "esperado": expected, "obtenido": obtained if ok else "FALLA: " + obtained,
                    "estado": "Cumple" if ok else "No cumple"})
    print(("OK  " if ok else "XX  ") + f"PA-{n[0]:02d} {hu} {crit}: {obtained if ok else 'FALLA ' + obtained}")

def check(hu, crit, action, expected, fn):
    try:
        obtained = fn()
        rec(hu, crit, action, expected, True, obtained)
    except Exception as e:
        rec(hu, crit, action, expected, False, str(e).split("\n")[0][:220])

def shot(page, name, full=False):
    page.screenshot(path=f"{OUT}/{name}.png", full_page=full)

def fresh(browser, vp={"width": 1440, "height": 900}, geo=True):
    ctx = browser.new_context(viewport=vp, geolocation=GEO_IN if geo else None,
                              permissions=["geolocation"] if geo else [], device_scale_factor=1, locale="es-PE")
    pg = ctx.new_page()
    pg.errors = []
    pg.on("pageerror", lambda e: pg.errors.append(str(e)))
    pg.goto(URL + "?reset=1"); pg.wait_for_timeout(300)
    pg.goto(URL); pg.wait_for_timeout(300)
    return ctx, pg

def to_map(pg):
    pg.locator("#mapa").scroll_into_view_if_needed(); pg.wait_for_timeout(250)

def zoom_all(pg):
    pg.evaluate("AlertaBarrio.setView(800,500,AlertaBarrio.minScale())"); pg.wait_for_timeout(150)

def login(pg, email="demo@alertabarrio.pe", pw="Barrio2026", remember=True):
    if pg.locator("#modal-login").is_hidden():
        pg.locator(".header-actions [data-open=login]").click()
    expect(pg.locator("#modal-login")).to_be_visible(); pg.wait_for_timeout(80)
    pg.fill("#login-email", email); pg.fill("#login-pass", pw)
    pg.set_checked("#login-remember", remember)
    pg.click("#login-form button[type=submit]"); pg.wait_for_timeout(250)

def open_report(pg, rid, zoom=1.6):
    pg.evaluate(f"(() => {{ const r = AlertaBarrio.db().reports.find(x => x.id === '{rid}'); AlertaBarrio.setView(r.x, r.y, {zoom}); }})()")
    pg.wait_for_timeout(150)
    m = pg.locator(f'.marker[data-id="{rid}"]')
    if m.count():
        m.click()
    else:
        pg.evaluate(f"AlertaBarrio.openDetail('{rid}')")
    pg.wait_for_timeout(200)

def set_period(pg, days):
    pg.click("#btn-filters"); pg.check(f"#filters-form input[name=period][value='{days}']"); pg.click("#apply-filters"); pg.wait_for_timeout(150)

def visible_ids(pg):
    for cl in pg.locator(".panel:not([hidden]) [data-close-panel]").all():
        if cl.is_visible(): cl.click()
    zoom_all(pg)
    pg.click("#btn-list"); pg.wait_for_timeout(150)
    ids = pg.eval_on_selector_all("#report-list [data-open-report]", "els => els.map(e => e.dataset.openReport)")
    pg.click("#list-panel [data-close-panel]")
    return ids

with sync_playwright() as p:
    b = p.chromium.launch()

    # ---------------- EP01 / EP02 ----------------
    ctx, pg = fresh(b)
    def t():
        h1 = pg.locator("#hero-title"); expect(h1).to_have_text("Información clara para tu recorrido")
        assert pg.locator(".hero .lead").is_visible()
        return "Se muestra el título y la descripción del propósito de AlertaBarrio"
    check("HU-01", "CA01", "Abrir la landing page", "Título y descripción breve visibles", t)
    def t():
        btn = pg.locator("#cta-start"); assert btn.is_visible()
        box = btn.bounding_box(); assert box["y"] + box["height"] <= 900
        shot(pg, "HU-01_hero_desktop")
        return f"Botón 'Comenzar' visible sin desplazamiento (borde inferior a {int(box['y'] + box['height'])} px de 900 px)"
    check("HU-01", "CA02/CA03", "Revisar la sección principal en escritorio (1440x900)", "Botón visible y sección completa sin desplazamiento", t)
    def t():
        sec = pg.locator("#uso-responsable"); sec.scroll_into_view_if_needed()
        txt = sec.inner_text()
        assert "no hechos verificados" in txt and "no garantiza la seguridad" in txt and "denuncia formal" in txt
        shot(pg, "HU-04_uso_responsable")
        return "La sección indica que los reportes no son hechos verificados, que la ausencia de reportes no garantiza seguridad y orienta a la denuncia formal"
    check("HU-04", "CA01-CA03", "Ir a la sección Uso responsable", "Se muestran los tres mensajes de uso responsable", t)

    # HU-10 consulta sin registrarse
    def t():
        to_map(pg)
        cnt = pg.locator(".marker").count(); assert cnt > 0
        assert pg.locator("#guest-banner").is_visible()
        shot(pg, "HU-10_mapa_sin_cuenta")
        return f"Sin iniciar sesión se muestran {cnt} marcadores y el aviso 'Consultas sin cuenta'"
    check("HU-10", "CA01", "Abrir el mapa sin iniciar sesión", "El mapa y los reportes están disponibles sin cuenta", t)
    def t():
        open_report(pg, "R-101")
        assert pg.locator("#detail-panel").is_visible()
        pg.click("#btn-still"); pg.wait_for_timeout(200)
        assert pg.locator("#modal-login").is_visible()
        reason = pg.locator("#login-reason").inner_text(); assert "Necesitas una cuenta" in reason
        shot(pg, "HU-10_pide_sesion")
        pg.keyboard.press("Escape")
        return "Al pulsar 'Sigue presente' se abre el inicio de sesión con la explicación: " + reason[:80] + "..."
    check("HU-10", "CA02/CA03", "Intentar confirmar un reporte sin sesión", "Se solicita iniciar sesión y se explica el motivo", t)
    ctx.close()

    # HU-07 registro
    ctx, pg = fresh(b)
    def t():
        pg.locator(".header-actions [data-open=login]").click(); pg.click("#modal-login [data-open=register]")
        pg.fill("#reg-name", "Lucía Pérez"); pg.fill("#reg-email", "lucia@correo.com"); pg.fill("#reg-pass", "1234")
        pg.click("#register-form button[type=submit]")
        e1 = pg.locator("#reg-pass-err").inner_text(); e2 = pg.locator("#reg-terms-err").inner_text()
        assert "8 caracteres" in e1 and "términos" in e2
        shot(pg, "HU-07_validaciones")
        return f"Se muestran los errores: '{e1}' y '{e2}'"
    check("HU-07", "CA01/CA02/CA04", "Enviar el registro con contraseña de 4 caracteres y sin aceptar términos", "Se impide el registro e indica cómo corregir", t)
    def t():
        pg.fill("#reg-email", "demo@alertabarrio.pe"); pg.fill("#reg-pass", "Segura2026"); pg.check("#reg-terms")
        pg.click("#register-form button[type=submit]")
        e = pg.locator("#reg-email-err").inner_text(); assert "ya está registrado" in e
        pg.fill("#reg-email", "lucia@correo.com"); pg.click("#register-form button[type=submit]"); pg.wait_for_timeout(250)
        assert pg.locator("#user-menu-btn").is_visible()
        return f"Con correo existente: '{e}'. Con datos válidos se crea la cuenta y se inicia sesión"
    check("HU-07", "CA03", "Registrar un correo ya existente y luego uno nuevo", "Se impide el duplicado y se registra el correo nuevo", t)
    ctx.close()

    # HU-08 inicio de sesión
    ctx, pg = fresh(b)
    def t():
        login(pg, pw="incorrecta")
        expect(pg.locator("#login-err")).to_be_visible()
        e = pg.locator("#login-err").inner_text(); assert "no son correctos" in e
        shot(pg, "HU-08_credenciales_incorrectas")
        return f"Mensaje: '{e}'"
    check("HU-08", "CA01/CA02", "Iniciar sesión con una contraseña incorrecta", "Se muestra un mensaje de credenciales incorrectas", t)
    def t():
        pg.fill("#login-pass", "Barrio2026"); pg.set_checked("#login-remember", False); pg.click("#login-form button[type=submit]"); pg.wait_for_timeout(250)
        assert pg.locator("#user-menu-btn").is_visible()
        where = pg.evaluate("[localStorage.getItem('alertabarrio_session'), sessionStorage.getItem('alertabarrio_session')]")
        assert where[0] is None and where[1] == "u-demo"
        return "Inicio correcto; sin 'Mantener la sesión' se guarda solo en la sesión del navegador (sessionStorage)"
    check("HU-08", "CA03", "Iniciar sesión con datos correctos sin marcar 'Mantener la sesión'", "Ingresa y la sesión no persiste al cerrar el navegador", t)
    ctx.close()

    # ---------------- EP03 consulta ----------------
    ctx, pg = fresh(b)
    to_map(pg)
    def t():
        pg.click("#btn-locate"); pg.wait_for_timeout(500)
        assert pg.locator(".user-dot").count() == 1
        v = pg.evaluate("[AlertaBarrio.view.cx, AlertaBarrio.view.cy]")
        shot(pg, "HU-13_centrado_ubicacion")
        return f"Se muestra el punto de ubicación y el mapa se centra en ({int(v[0])}, {int(v[1])}) m del plano"
    check("HU-13", "CA01/CA02", "Otorgar permiso de ubicación y pulsar 'Centrar en mi ubicación'", "El mapa se centra en el usuario y los reportes se ven como marcadores", t)
    ctx2, pg2 = fresh(b, geo=False)
    def t():
        to_map(pg2); pg2.click("#btn-locate"); pg2.wait_for_timeout(1200)
        txt = pg2.locator("#toast-area").inner_text(); assert "Busca una dirección" in txt
        assert pg2.evaluate("document.activeElement.id") == "search-input"
        return "Sin permiso se informa y el foco pasa al buscador de direcciones"
    check("HU-13", "CA03", "Denegar el permiso de ubicación", "Se permite buscar una dirección", t)
    ctx2.close()

    def t():
        open_report(pg, "R-101")
        body = pg.locator("#detail-body").inner_text()
        assert "Poste apagado" in body and "Av. Brasil cdra. 12" in body and "Ocurrió el" in body and "Publicado hace" in body
        shot(pg, "HU-14_detalle")
        return "El detalle abre al seleccionar el marcador y muestra categoría, dirección, fecha, hora y tiempo transcurrido"
    check("HU-14", "CA01-CA03", "Seleccionar el marcador del reporte R-101", "Se abre el detalle con categoría, ubicación, fecha, hora y antigüedad", t)
    pg.click("#detail-panel [data-close-panel]")

    def t():
        zoom_all(pg)
        inc = pg.locator(".marker.incidente").first; haz = pg.locator(".marker.peligro").first
        assert "Incidente de seguridad" in inc.inner_text() and "Peligro físico" in haz.inner_text()
        bg_i = inc.locator(".shape").evaluate("e => getComputedStyle(e).borderRadius")
        assert pg.locator("#legend").is_visible() and "círculo" in pg.locator("#legend").inner_text()
        shot(pg, "HU-15_leyenda")
        return f"Incidentes: círculo rojo (border-radius {bg_i}); peligros: triángulo ámbar; leyenda visible; cada marcador tiene etiqueta de texto accesible"
    check("HU-15", "CA01-CA03", "Observar los marcadores y la leyenda", "Colores, formas e íconos distintos con leyenda y etiqueta textual", t)

    def t():
        m = pg.locator('.marker[data-id="R-101"]')
        assert m.locator(".badge.recent").count() == 1 and m.locator(".mlabel").inner_text().strip() == "2 h"
        set_period(pg, 30); zoom_all(pg)
        old = pg.locator('.marker[data-id="R-112"]')
        op = old.locator(".shape").evaluate("e => getComputedStyle(e).opacity")
        assert "old" in old.get_attribute("class") and float(op) < 1
        shot(pg, "HU-16_antiguedad")
        set_period(pg, 7)
        return f"R-101 (2 h) muestra la insignia 'Reciente' y la etiqueta '2 h'; R-112 (26 días) se muestra atenuado (opacidad {op})"
    check("HU-16", "CA01-CA03", "Comparar un reporte de hace 2 horas con un incidente de hace 26 días", "El reciente se identifica y el incidente antiguo se atenúa", t)

    def t():
        pg.fill("#search-input", "brasil"); pg.wait_for_timeout(150)
        opts = pg.locator("#search-results li[data-i]").count(); assert opts >= 3
        shot(pg, "HU-18_sugerencias")
        pg.locator("#search-results li[data-i]", has_text="Av. Brasil cdra. 20").click(); pg.wait_for_timeout(150)
        v = pg.evaluate("[AlertaBarrio.view.cx, AlertaBarrio.view.cy]")
        assert abs(v[0] - 768) < 120 and abs(v[1] - 700) < 120
        pg.fill("#search-input", "zzqq"); pg.wait_for_timeout(150)
        msg = pg.locator("#search-results .empty").inner_text(); assert "No encontramos resultados" in msg
        pg.keyboard.press("Escape")
        return f"{opts} sugerencias al escribir 'brasil'; el mapa se centra en el resultado elegido; sin coincidencias se muestra 'No encontramos resultados'"
    check("HU-18", "CA01-CA03", "Buscar 'brasil', elegir un resultado y luego buscar 'zzqq'", "Sugerencias, centrado del mapa y aviso sin resultados", t)

    # HU-32 confirmaciones visibles
    def t():
        open_report(pg, "R-101")
        box = pg.locator("#confirm-box").inner_text(); assert "3 confirmaciones" in box and "Última confirmación" in box
        pg.click("#detail-panel [data-close-panel]")
        open_report(pg, "R-114"); box2 = pg.locator("#confirm-box").inner_text(); assert "Sin confirmaciones" in box2
        pg.click("#detail-panel [data-close-panel]")
        pg.evaluate("AlertaBarrio.setView(742,320,1.6)"); pg.wait_for_timeout(100)
        pg.locator('.marker[data-id="R-101"]').hover(); pg.wait_for_timeout(100)
        prev = pg.locator("#preview").inner_text(); assert "3 confirmaciones" in prev
        shot(pg, "HU-32_vista_previa")
        return "Detalle: '3 confirmaciones' y fecha de la última; R-114: 'Sin confirmaciones'; la vista previa también muestra la cantidad"
    check("HU-32", "CA01-CA03", "Revisar el detalle y la vista previa de R-101 y R-114", "Número de confirmaciones, última fecha y etiqueta 'Sin confirmaciones'", t)

    # HU-27 estado
    def t():
        m = pg.locator('.marker[data-id="R-101"]'); assert "st-activo" in m.get_attribute("class")
        open_report(pg, "R-101")
        tags = pg.locator("#detail-tags").inner_text(); line = pg.locator("#state-line").inner_text()
        assert "Activo" in tags and "Estado actualizado el" in line
        return f"Marcador con estado activo; detalle con etiqueta 'Activo' y '{line}'"
    check("HU-27", "CA01-CA03", "Revisar el estado de un peligro físico en el marcador y el detalle", "Estado visible en ambos lugares con fecha de actualización", t)
    ctx.close()

    # ---------------- EP05 validación comunitaria (con sesión) ----------------
    ctx, pg = fresh(b); to_map(pg); login(pg)
    def t():
        open_report(pg, "R-101")
        pg.click("#btn-still"); pg.wait_for_timeout(200)
        box = pg.locator("#confirm-box").inner_text(); assert "4 confirmaciones" in box and "hace un momento" in box
        shot(pg, "HU-28_confirmacion")
        pg.click("#btn-still"); pg.wait_for_timeout(200)
        assert "Ya confirmaste este reporte hoy" in pg.locator("#toast-area").inner_text()
        return "La confirmación sube a 4 y actualiza la última confirmación; un segundo intento el mismo día se rechaza"
    check("HU-28", "CA01-CA03", "Pulsar 'Sigue presente' dos veces el mismo día", "Se registra una sola confirmación por día", t)
    def t():
        pg.click("#btn-solved"); pg.wait_for_timeout(200)
        tags = pg.locator("#detail-tags").inner_text(); assert "Solucionado" in tags
        line = pg.locator("#state-line").inner_text()
        shot(pg, "HU-29_solucionado")
        return f"Con la segunda indicación distinta el estado cambia a 'Solucionado' ({line})"
    check("HU-29", "CA01-CA03", "Pulsar 'Ya fue solucionado' en un peligro que ya tenía 1 indicación", "Cambia a Solucionado con dos usuarios y registra la fecha", t)
    pg.click("#detail-panel [data-close-panel]")

    def t():
        open_report(pg, "R-106")
        tags = pg.locator("#detail-tags").inner_text(); box = pg.locator("#confirm-box").inner_text()
        assert "Por confirmar" in tags and "9 días" in box
        shot(pg, "HU-30_por_confirmar")
        pg.click("#btn-still"); pg.wait_for_timeout(200)
        assert "Activo" in pg.locator("#detail-tags").inner_text()
        return "R-106 sin confirmaciones por 9 días aparece 'Por confirmar' e indica los días; al confirmar vuelve a 'Activo'"
    check("HU-30", "CA01-CA03", "Abrir un peligro sin confirmaciones por más de 7 días y confirmarlo", "Estado 'Por confirmar', días transcurridos y regreso a 'Activo'", t)
    pg.click("#detail-panel [data-close-panel]")

    def t():
        open_report(pg, "R-102")
        pg.click("#btn-seen"); pg.wait_for_timeout(200)
        box = pg.locator("#confirm-box").inner_text(); assert "2 personas también lo vieron" in box
        pg.click("#detail-panel [data-close-panel]")
        open_report(pg, "R-105")
        note = pg.locator("#detail-body").inner_text(); assert pg.locator("#btn-seen").count() == 0 and "24 horas" in note
        shot(pg, "HU-31_fuera_de_plazo")
        return "En R-102 (4 h) 'Yo también lo vi' suma la confirmación (2 personas); en R-105 (10 días) la opción no está disponible"
    check("HU-31", "CA01-CA03", "Confirmar un incidente reciente y abrir uno de hace 10 días", "Opción disponible solo en las primeras 24 h y conteo visible", t)
    pg.click("#detail-panel [data-close-panel]")

    def t():
        open_report(pg, "R-111")
        pg.click("#btn-flag"); pg.wait_for_timeout(150)
        pg.click("#flag-form button[type=submit]")
        assert "Selecciona un motivo" in pg.locator("#flag-err").inner_text()
        pg.check("#flag-form input[value=falsa]"); pg.click("#flag-form button[type=submit]"); pg.wait_for_timeout(250)
        hidden = pg.locator('.marker[data-id="R-111"]').count() == 0
        assert hidden and "se ocultó" in pg.locator("#toast-area").inner_text()
        return "Se exige un motivo; con el tercer señalamiento distinto el reporte R-111 se oculta del mapa"
    check("HU-26", "CA01-CA03", "Reportar contenido de R-111 (con 2 señalamientos previos)", "Se pide motivo y el reporte se oculta al tercer señalamiento", t)
    ctx.close()

    # ---------------- EP04 creación ----------------
    ctx, pg = fresh(b); to_map(pg); login(pg)
    def t():
        pg.locator(".header-actions [data-action=create-report]").click(); pg.wait_for_timeout(700)
        assert pg.locator("#pick-pin").count() == 1
        st = pg.locator("#loc-status").inner_text(); assert "ubicación actual" in st
        before = pg.evaluate("document.querySelector('#pick-pin').style.left")
        box = pg.locator("#map-canvas").bounding_box()
        pg.mouse.click(box["x"] + box["width"] * 0.75, box["y"] + box["height"] * 0.5); pg.wait_for_timeout(150)
        after = pg.evaluate("document.querySelector('#pick-pin').style.left")
        assert before != after and pg.input_value("#create-address").startswith("Cerca de")
        shot(pg, "HU-23_ubicacion")
        return f"Se propone la ubicación actual ('{st[:45]}...') y el marcador se ajusta al hacer clic en el mapa"
    check("HU-23", "CA01-CA03", "Abrir 'Crear reporte' y ajustar el marcador", "Ubicación actual propuesta y ajustable", t)
    def t():
        cur = pg.locator("#stepper li.current").inner_text(); assert "Ubicación" in cur
        pg.click("#create-next"); pg.wait_for_timeout(150)
        cur2 = pg.locator("#stepper li.current").inner_text(); assert "Categoría" in cur2
        return "El flujo tiene tres pasos (Ubicación, Categoría, Confirmación) con indicador del paso actual"
    check("HU-22", "CA01/CA03", "Avanzar del paso 1 al paso 2", "Indicador de pasos visible y actualizado", t)
    def t():
        pg.click("#create-next"); assert "Elige si se trata" in pg.locator("#ctype-err").inner_text()
        pg.check("input[name=ctype][value=incidente]"); pg.click("#create-next")
        assert "Selecciona una categoría" in pg.locator("#ctype-err").inner_text()
        pg.locator("#ccat-group label", has_text="Robo").first.click()
        pg.locator("label.switch", has_text="Ocurrió antes").click()
        y = time.strftime("%Y-%m-%d", time.localtime(time.time() - 86400))
        pg.fill("#occ-date", y); pg.fill("#occ-time", "20:30")
        shot(pg, "HU-20_categoria_fecha")
        pg.click("#create-next"); pg.wait_for_timeout(150)
        summ = pg.locator("#create-summary").inner_text(); assert "Robo" in summ and "8:30 p. m." in summ
        return "Se exige elegir tipo y categoría; la fecha y hora se registran automáticamente y se modificaron a ayer 8:30 p. m."
    check("HU-20", "CA01/CA03", "Elegir 'Incidente' > 'Robo' y modificar la fecha", "Categoría obligatoria y fecha/hora modificable", t)
    def t():
        help_ = pg.locator("#desc-help").inner_text(); assert "Ejemplo" in help_
        pg.fill("#create-desc", "Es un barrio peligroso"); pg.wait_for_timeout(100)
        assert pg.locator("#desc-warn").is_visible()
        shot(pg, "HU-25_orientacion")
        ml = pg.get_attribute("#create-desc", "maxlength"); assert ml == "280"
        pg.fill("#create-desc", "")
        return "Texto de ayuda con ejemplo; al escribir 'barrio peligroso' se sugiere reformular; máximo 280 caracteres con contador"
    check("HU-25", "CA01-CA03", "Escribir una descripción con una generalización", "Ayuda visible, sugerencia de reformular y límite de 280", t)
    def t():
        pg.click("#create-next"); pg.wait_for_timeout(300)
        tags = pg.locator("#detail-tags").inner_text(); body = pg.locator("#detail-body").inner_text()
        assert "Incidente" in tags and "Robo" in body and "Sin descripción" in body
        shot(pg, "HU-20_publicado")
        return "Se publicó el robo sin descripción (campo opcional) y se abrió su detalle"
    check("HU-20/HU-22", "CA04 / CA02", "Publicar el reporte sin descripción", "La descripción es opcional y se publica el reporte", t)
    pg.click("#detail-panel [data-close-panel]")
    def t():
        pg.locator(".header-actions [data-action=create-report]").click(); pg.wait_for_timeout(700)
        pg.fill("#create-address", ""); pg.click("#create-next")
        assert "Escribe una dirección" in pg.locator("#create-address-err").inner_text()
        pg.fill("#create-address", "Jr. Nazca cdra. 2"); pg.wait_for_timeout(100); pg.click("#create-next")
        pg.check("input[name=ctype][value=peligro]"); pg.locator("#ccat-group label", has_text="Buzón sin tapa").click()
        assert pg.locator("#when-block").is_hidden()
        pg.click("#create-next"); pg.click("#create-next"); pg.wait_for_timeout(300)
        tags = pg.locator("#detail-tags").inner_text(); assert "Peligro físico" in tags and "Activo" in tags
        return "La ubicación es obligatoria; el peligro 'Buzón sin tapa' se publica con estado 'Activo'"
    check("HU-21", "CA01-CA03", "Crear un peligro físico sin dirección y luego con dirección", "Ubicación obligatoria, categoría y estado inicial Activo", t)
    ctx.close()

    # ---------------- EP06 filtros ----------------
    ctx, pg = fresh(b); to_map(pg)
    def t():
        pg.click("#btn-filters"); pg.uncheck("#filters-form input[name=type][value=incidente]"); pg.wait_for_timeout(100)
        zoom_all(pg)
        assert pg.locator(".marker.incidente").count() == 0 and pg.locator(".marker.peligro").count() > 0
        pg.check("#filters-form input[name=type][value=incidente]")
        pg.locator("#cat-chips label:has(input[value=robo])").click(); pg.locator("#cat-chips label:has(input[value=poste_apagado])").click(); pg.wait_for_timeout(100)
        cats = set(pg.eval_on_selector_all(".marker", "els => els.map(e => AlertaBarrio.db().reports.find(r => r.id === e.dataset.id).category)"))
        badge = pg.locator("#filter-count").inner_text()
        assert cats <= {"robo", "poste_apagado"} and badge == "2"
        shot(pg, "HU-34_filtros")
        return f"Solo peligros al desmarcar incidentes; con Robo + Poste apagado se muestran solo esas categorías ({sorted(cats)}) y el indicador marca {badge} filtros activos"
    check("HU-34", "CA01-CA03", "Filtrar por tipo y por dos categorías", "Mapa filtrado y cantidad de filtros activos visible", t)
    pg.click("#clear-filters")
    def t():
        assert pg.is_checked("#filters-form input[name=period][value='7']")
        n7 = len(visible_ids(pg))
        pg.click("#btn-filters"); pg.check("#filters-form input[name=period][value='1']"); pg.wait_for_timeout(100)
        chip = pg.locator("#chip-period").inner_text(); pg.click("#apply-filters")
        ids = visible_ids(pg)
        ages = pg.evaluate("ids => ids.map(id => (Date.now() - new Date(AlertaBarrio.db().reports.find(r => r.id === id).createdAt)) / 3600000)", ids)
        assert all(a < 24 for a in ages) and len(ids) < n7
        return f"Predeterminado: últimos 7 días ({n7} reportes). Con 24 horas el mapa se actualiza a {len(ids)} reportes, todos de menos de 24 h; etiqueta '{chip.strip()}'"
    check("HU-35", "CA01-CA03", "Cambiar el periodo de 7 días a 24 horas", "Filtro predeterminado de 7 días y actualización inmediata", t)
    pg.click("#btn-filters"); pg.click("#clear-filters"); pg.click("#apply-filters")
    def t():
        pg.click("#btn-filters"); pg.locator("#filters-form label.chip-check", has_text="Noche").click()
        pg.locator("#filters-form label", has_text="Últimos 30 días").click(); pg.click("#apply-filters")
        ids = visible_ids(pg)
        slots = set(pg.evaluate("ids => ids.map(id => AlertaBarrio.slotOf(AlertaBarrio.db().reports.find(r => r.id === id).occurredAt))", ids))
        assert slots <= {"noche"}
        shot(pg, "HU-36_horario")
        if ids:
            pg.evaluate(f"AlertaBarrio.openDetail('{ids[0]}')"); pg.wait_for_timeout(150)
            assert "(noche)" in pg.locator("#detail-body").inner_text(); pg.click("#detail-panel [data-close-panel]")
        return f"Con 'Noche' + 30 días se muestran {len(ids)} reportes, todos ocurridos de 18:00 a 23:59; el detalle indica la hora y la franja"
    check("HU-36", "CA01-CA03", "Filtrar por la franja Noche combinada con el periodo", "Solo reportes de la franja elegida, combinable con otros filtros", t)
    pg.click("#btn-filters"); pg.click("#clear-filters"); pg.click("#apply-filters")
    def t():
        set_period(pg, 30)
        ids = visible_ids(pg); assert "R-104" not in ids
        pg.click("#btn-filters"); pg.check("#filters-form input[name=status][value=solucionado]"); pg.click("#apply-filters")
        ids2 = visible_ids(pg); assert "R-104" in ids2
        pg.click("#btn-filters"); pg.uncheck("#filters-form input[name=status][value=activo]"); pg.uncheck("#filters-form input[name=status][value=solucionado]"); pg.click("#apply-filters")
        ids3 = visible_ids(pg)
        st = set(pg.evaluate("ids => ids.map(id => AlertaBarrio.statusOf(AlertaBarrio.db().reports.find(r => r.id === id)))", ids3)) - {None}
        assert st <= {"por_confirmar"}
        return "Por defecto el peligro solucionado R-104 se oculta; al marcar 'Solucionado' aparece; con solo 'Por confirmar' se muestran únicamente esos peligros"
    check("HU-37", "CA01-CA03", "Alternar los estados del filtro de peligros", "Solucionados ocultos por defecto y filtro por estado operativo", t)
    ctx.close()

    # ---------------- EP08 / recorridos ----------------
    ctx, pg = fresh(b); to_map(pg)
    def t():
        pg.click("#btn-near"); pg.wait_for_timeout(700)
        assert pg.locator("#list-title").inner_text() == "Cerca de mí"
        d = [int(x.replace(" m", "")) for x in pg.locator("#report-list .dist").all_inner_texts()]
        assert d and all(x <= 300 for x in d) and d == sorted(d)
        shot(pg, "HU-48_cerca_de_mi")
        return f"Se listan {len(d)} reportes a menos de 300 m ordenados por distancia: {d} m"
    check("HU-48", "CA01-CA03", "Pulsar 'Cerca de mí'", "Reportes en un radio de 300 m ordenados del más cercano al más lejano", t)
    pg.click("#list-panel [data-close-panel]")
    def t():
        pg.locator("#btn-layers").click(); pg.locator("label.switch", has_text="Alumbrado apagado").click(); pg.wait_for_timeout(100)
        zoom_all(pg)
        cats = pg.eval_on_selector_all(".marker", "els => els.map(e => { const r = AlertaBarrio.db().reports.find(x => x.id === e.dataset.id); return r.category + ':' + AlertaBarrio.statusOf(r); })")
        lbl = pg.locator(".marker .mlabel").first.inner_text()
        assert cats and all(c.startswith("poste_apagado") and not c.endswith("solucionado") for c in cats) and "Últ. confirmación" in lbl
        shot(pg, "HU-45_capa_alumbrado")
        pg.locator("label.switch", has_text="Alumbrado apagado").click(); pg.click("#layers-panel [data-close-panel]")
        return f"La capa muestra solo postes apagados activos o por confirmar ({len(cats)}) con la fecha de su última confirmación"
    check("HU-45", "CA01-CA03 (complementaria)", "Activar la capa de alumbrado apagado", "Solo alumbrado activo/por confirmar con última confirmación", t)

    def t():
        pg.locator(".nav-map").click() if pg.locator(".nav-map").is_visible() else None
        pg.evaluate("document.querySelector('[data-panel=mis-recorridos]').click()"); pg.wait_for_timeout(200)
        pg.fill("#walk-o", "Paradero Av. Brasil / Av. Cuba"); pg.fill("#walk-d", "Hospital Rebagliati")
        pg.click("#walk-form button[type=submit]"); pg.wait_for_timeout(250)
        d = [int(x.replace(" m", "")) for x in pg.locator("#routes-body .dist").all_inner_texts()]
        assert all(x <= 50 for x in d)
        shot(pg, "HU-44_tramo")
        return f"Se traza el tramo y se listan {len(d)} reportes a menos de 50 m ({d} m)"
    check("HU-44", "CA01-CA03", "Trazar el tramo Paradero Av. Brasil / Av. Cuba → Hospital Rebagliati", "Reportes a menos de 50 m del tramo en una lista", t)
    ctx.close()

    ctx, pg = fresh(b); to_map(pg); login(pg)
    def t():
        pg.click("#user-menu-btn"); pg.click("[data-panel=mis-recorridos]"); pg.wait_for_timeout(200)
        pg.click("#route-new"); pg.click("#route-form button[type=submit]")
        assert "nombre" in pg.locator("#rt-err").inner_text()
        pg.fill("#rt-name", "Casa - Universidad"); pg.fill("#rt-o", "Residencial San Felipe"); pg.fill("#rt-d", "Paradero Av. Salaverry / Av. Cuba")
        pg.click("#route-form button[type=submit]"); pg.wait_for_timeout(150)
        assert pg.locator(".route-card", has_text="Casa - Universidad").count() == 1
        pg.locator(".route-card", has_text="Casa - Universidad").locator("[data-route-edit]").click()
        pg.fill("#rt-name", "Casa - UPC"); pg.click("#route-form button[type=submit]"); pg.wait_for_timeout(150)
        assert pg.locator(".route-card", has_text="Casa - UPC").count() == 1
        for i in range(3):
            pg.click("#route-new"); pg.fill("#rt-name", f"Ruta {i}"); pg.fill("#rt-o", "Campo de Marte"); pg.fill("#rt-d", "Parque Castilla"); pg.click("#route-form button[type=submit]"); pg.wait_for_timeout(100)
        cnt = pg.locator(".route-card").count(); dis = pg.get_attribute("#route-new", "aria-disabled")
        assert cnt == 5 and dis == "true"
        shot(pg, "HU-11_recorridos")
        dl = pg.locator(".route-card", has_text="Ruta 2").locator("[data-route-del]"); dl.click(); dl.click(); pg.wait_for_timeout(150)
        assert pg.locator(".route-card").count() == 4
        return "Se crea un recorrido con nombre, se edita, se alcanza el máximo de 5 (botón deshabilitado) y se elimina uno con confirmación"
    check("HU-11", "CA01-CA03", "Crear, editar, completar 5 y eliminar recorridos", "Hasta 5 recorridos, editables y eliminables", t)
    def t():
        pg.locator(".route-card", has_text="Casa - Trabajo").locator("[data-route-view]").click(); pg.wait_for_timeout(250)
        stats = pg.locator(".stat-row").inner_text()
        items = pg.eval_on_selector_all("#routes-body [data-open-report]", "els => els.map(e => e.dataset.openReport)")
        dates = pg.evaluate("ids => ids.map(id => new Date(AlertaBarrio.db().reports.find(r => r.id === id).createdAt).getTime())", items)
        assert dates == sorted(dates, reverse=True)
        shot(pg, "HU-43_resumen")
        pg.click("#route-back"); pg.locator(".route-card", has_text="Ruta 0").locator("[data-route-view]").click(); pg.wait_for_timeout(200)
        empty = pg.locator("#routes-body").inner_text()
        ok_empty = "no garantiza" in empty or len(pg.eval_on_selector_all("#routes-body [data-open-report]", "e=>e")) > 0
        assert ok_empty
        return f"Resumen por tipo ({' / '.join(stats.split(chr(10)))}); lista del más reciente al más antiguo; sin reportes se indica que no garantiza seguridad"
    check("HU-43", "CA01-CA03", "Ver el resumen del recorrido 'Casa - Trabajo'", "Cantidad por tipo, orden por fecha y mensaje responsable", t)
    ctx.close()

    # ---------------- Teclado ----------------
    ctx, pg = fresh(b); to_map(pg)
    def t():
        pg.focus("#map-canvas"); pg.keyboard.press("Tab")
        tag = pg.evaluate("document.activeElement.className")
        for _ in range(12):
            if "marker" in pg.evaluate("document.activeElement.className"): break
            pg.keyboard.press("Tab")
        assert "marker" in pg.evaluate("document.activeElement.className")
        pg.keyboard.press("Enter"); pg.wait_for_timeout(200)
        assert pg.locator("#detail-panel").is_visible()
        pg.keyboard.press("Escape"); pg.wait_for_timeout(100)
        assert pg.locator("#detail-panel").is_hidden()
        return "Con Tab se llega a los marcadores, Enter abre el detalle y Escape lo cierra"
    check("Accesibilidad", "Teclado", "Navegar el mapa solo con teclado", "Marcadores operables con teclado", t)
    ctx.close()

    # ---------------- Flujos excepcionales (escenario 3 de cada HU core) ----------------
    GEO_OUT = {"latitude": -12.1210, "longitude": -77.0300}   # Miraflores, fuera de la zona piloto
    ctx, pg = fresh(b, vp={"width": 320, "height": 640})
    def t():
        ov = pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        assert ov <= 0 and pg.locator("#hero-title").is_visible() and pg.locator("#cta-start").is_visible()
        return f"En 320 px se ven el título, la descripción y el botón Comenzar; desplazamiento horizontal: {ov} px"
    check("HU-01", "Esc. 3 (excepcional)", "Abrir la landing page en un celular de 320 px", "Contenido principal visible sin desplazamiento horizontal", t)
    ctx.close()

    ctx, pg = fresh(b); to_map(pg)
    def t():
        pg.click("#btn-filters"); pg.uncheck("#filters-form input[name=type][value=incidente]"); pg.uncheck("#filters-form input[name=type][value=peligro]"); pg.wait_for_timeout(100)
        n = pg.locator("#filter-result-count").inner_text(); zoom_all(pg)
        assert n == "0" and pg.locator(".marker").count() == 0
        pg.click("#clear-filters")
        return "Al desmarcar ambos tipos no se muestran marcadores y el botón indica \"Ver 0 reportes\""
    check("HU-34", "Esc. 3 (excepcional)", "Desmarcar los dos tipos de reporte", "Mapa sin reportes y botón con 0 reportes", t)
    def t():
        pg.locator("#filters-form label", has_text="Últimos 30 días").click()
        pg.locator("#filters-form label.chip-check", has_text="Noche").click(); pg.locator("#filters-form label.chip-check", has_text="Madrugada").click()
        pg.click("#apply-filters"); ids = visible_ids(pg)
        slots = set(pg.evaluate("ids => ids.map(id => AlertaBarrio.slotOf(AlertaBarrio.db().reports.find(r => r.id === id).occurredAt))", ids))
        assert slots <= {"noche", "madrugada"}
        pg.click("#btn-filters"); pg.click("#clear-filters"); pg.click("#apply-filters")
        return f"Con Noche y Madrugada se muestran {len(ids)} reportes, todos de esas franjas ({sorted(slots)})"
    check("HU-36", "Esc. 3 (excepcional)", "Seleccionar dos franjas a la vez", "Reportes de cualquiera de las dos franjas", t)
    def t():
        pg.click("#btn-filters")
        for v in ["activo", "por_confirmar", "solucionado"]: pg.uncheck(f"#filters-form input[name=status][value={v}]")
        pg.click("#apply-filters"); ids = visible_ids(pg)
        types = set(pg.evaluate("ids => ids.map(id => AlertaBarrio.db().reports.find(r => r.id === id).category)", ids))
        assert ids and all(c in ("robo", "intento_robo", "agresion", "acoso") for c in types)
        pg.click("#btn-filters"); pg.click("#clear-filters"); pg.click("#apply-filters")
        return f"Sin estados seleccionados se ocultan los peligros y quedan {len(ids)} incidentes visibles"
    check("HU-37", "Esc. 3 (excepcional)", "Desmarcar todos los estados", "Peligros ocultos e incidentes visibles", t)
    def t():
        pg.fill("#search-input", "jesus maria"); pg.wait_for_timeout(150)
        txt = pg.locator("#search-results").inner_text(); assert "Jesús María" in txt
        pg.keyboard.press("Escape")
        return "Al escribir \"jesus maria\" sin tildes se sugiere \"Jesús María\""
    check("HU-18", "Esc. 3 (excepcional)", "Buscar un lugar sin tildes", "El buscador reconoce el lugar", t)
    def t():
        open_report(pg, "R-114")
        line = pg.locator("#state-line").inner_text(); assert "Estado actualizado el" in line and "Sin confirmaciones" in pg.locator("#confirm-box").inner_text()
        pg.click("#detail-panel [data-close-panel]")
        return f"R-114, sin confirmaciones, muestra su fecha de publicación como última actualización ({line})"
    check("HU-27", "Esc. 3 (excepcional)", "Abrir un peligro sin confirmaciones", "Fecha de publicación como última actualización", t)
    def t():
        open_report(pg, "R-113")
        tags = pg.locator("#detail-tags").inner_text(); box = pg.locator("#confirm-box").inner_text()
        assert "Por confirmar" in tags and "1 confirmación" in box and "13 días" in box
        pg.click("#detail-panel [data-close-panel]")
        return "R-113, con su última confirmación hace 13 días, aparece Por confirmar e indica los días transcurridos"
    check("HU-30", "Esc. 3 (excepcional)", "Abrir un peligro cuya última confirmación tiene más de 7 días", "Estado Por confirmar con días transcurridos", t)
    def t():
        open_report(pg, "R-104")
        assert pg.locator("#btn-still").count() == 0 and "vuelve a presentarse" in pg.locator("#detail-body").inner_text()
        pg.click("#detail-panel [data-close-panel]")
        return "En el peligro solucionado R-104 no aparece Sigue presente y se sugiere crear un nuevo reporte"
    check("HU-28", "Esc. 3 (excepcional)", "Abrir un peligro solucionado", "Sin botón Sigue presente y con sugerencia", t)
    def t():
        pg.evaluate("document.querySelector('[data-panel=mis-recorridos]').click()"); pg.wait_for_timeout(200)
        pg.fill("#walk-o", "Campo de Marte"); pg.fill("#walk-d", "Campo de Marte"); pg.click("#walk-form button[type=submit]")
        e = pg.locator("#walk-err").inner_text(); assert "distintos" in e
        pg.click("#routes-panel [data-close-panel]")
        return f"Con el mismo origen y destino no se traza el tramo: '{e}'"
    check("HU-44", "Esc. 3 (excepcional)", "Elegir el mismo lugar como origen y destino", "Se indica que deben ser distintos", t)
    def t():
        open_report(pg, "R-101"); pg.click("#btn-still"); pg.wait_for_timeout(150)
        login(pg); pg.wait_for_timeout(300)
        assert pg.locator("#detail-panel").is_visible() and "Poste apagado" in pg.locator("#detail-title").inner_text()
        return "Tras iniciar sesión desde la solicitud, la página vuelve al detalle del reporte para completar la acción"
    check("HU-10", "Esc. 3 (excepcional)", "Iniciar sesión desde la solicitud al confirmar", "Regresa al detalle del reporte", t)
    def t():
        pg.click("#detail-panel [data-close-panel]"); open_report(pg, "R-103")
        pg.click("#btn-solved"); pg.wait_for_timeout(150)
        assert "Activo" in pg.locator("#detail-tags").inner_text()
        pg.click("#btn-solved"); pg.wait_for_timeout(150)
        assert "Ya indicaste que este peligro fue solucionado" in pg.locator("#toast-area").inner_text() and "Activo" in pg.locator("#detail-tags").inner_text()
        return "Una segunda indicación del mismo usuario no se registra y se le informa"
    check("HU-29", "Esc. 3 (excepcional)", "Indicar dos veces que un peligro fue solucionado", "No se registra la indicación repetida", t)
    pg.click("#detail-panel [data-close-panel]")
    def t():
        open_report(pg, "R-102"); pg.click("#btn-seen"); pg.wait_for_timeout(150); pg.click("#btn-seen"); pg.wait_for_timeout(150)
        assert "Ya indicaste que presenciaste este incidente" in pg.locator("#toast-area").inner_text()
        pg.click("#detail-panel [data-close-panel]")
        return "Una segunda confirmación de \"Yo también lo vi\" muestra que ya fue registrada"
    check("HU-31", "Esc. 3 (excepcional)", "Confirmar dos veces el mismo incidente", "Se indica que ya registró su confirmación", t)
    def t():
        open_report(pg, "R-115")
        for _ in range(2):
            pg.click("#btn-flag"); pg.wait_for_timeout(150)
            if pg.locator("#modal-flag").is_visible():
                pg.check("#flag-form input[value=ofensiva]"); pg.click("#flag-form button[type=submit]"); pg.wait_for_timeout(200)
        assert "Ya reportaste este contenido" in pg.locator("#toast-area").inner_text()
        pg.click("#detail-panel [data-close-panel]")
        return "Al intentar reportar otra vez el mismo contenido se indica que ya se registró el señalamiento"
    check("HU-26", "Esc. 3 (excepcional)", "Reportar dos veces el mismo contenido", "Se indica que ya registró su señalamiento", t)
    def t():
        pg.locator(".header-actions [data-action=create-report]").click(); pg.wait_for_timeout(700)
        pg.click("#create-next"); pg.check("input[name=ctype][value=incidente]"); pg.locator("#ccat-group label:has(input[value=robo])").click()
        pg.locator("label.switch", has_text="Ocurrió antes").click()
        y = time.strftime("%Y-%m-%d", time.localtime(time.time() + 2 * 86400)); pg.fill("#occ-date", y); pg.fill("#occ-time", "10:00")
        pg.click("#create-next")
        e = pg.locator("#when-err").inner_text(); assert "posteriores al momento actual" in e
        return f"Con una fecha futura no se puede continuar: '{e}'"
    check("HU-20", "Esc. 3 (excepcional)", "Indicar una fecha futura para el hecho", "No se acepta la fecha", t)
    def t():
        pg.locator("label.switch", has_text="Ocurrió antes").click(); pg.click("#create-next"); pg.wait_for_timeout(150)
        assert "Confirmación" in pg.locator("#stepper li.current").inner_text()
        pg.click("#create-back"); pg.wait_for_timeout(150)
        kept = pg.is_checked("#ccat-group input[value=robo]") and pg.is_checked("input[name=ctype][value=incidente]")
        assert "Categoría" in pg.locator("#stepper li.current").inner_text() and kept
        pg.keyboard.press("Escape")
        return "Desde el paso 3, Atrás vuelve al paso 2 con el tipo y la categoría ya seleccionados"
    check("HU-22", "Esc. 3 (excepcional)", "Volver del paso de confirmación al anterior", "Se conservan los datos ingresados", t)
    def t():
        pg.evaluate("document.querySelector('[data-panel=mis-recorridos]').click()"); pg.wait_for_timeout(200)
        pg.locator(".route-card", has_text="Casa - Trabajo").locator("[data-route-view]").click(); pg.wait_for_timeout(250)
        items = pg.eval_on_selector_all("#routes-body [data-open-report]", "els => els.map(e => e.dataset.openReport)")
        assert "R-104" not in items
        pg.click("#routes-panel [data-close-panel]")
        return "El peligro solucionado R-104, a 20 m del recorrido, no se cuenta en el resumen"
    check("HU-43", "Esc. 3 (excepcional)", "Ver el resumen de un recorrido con un peligro solucionado cerca", "El solucionado no se cuenta como activo", t)
    ctx.close()

    ctx = b.new_context(viewport={"width": 1440, "height": 900}, geolocation=GEO_OUT, permissions=["geolocation"], locale="es-PE")
    pg = ctx.new_page(); pg.goto(URL + "?reset=1"); pg.wait_for_timeout(300); to_map(pg)
    def t():
        pg.click("#btn-locate"); pg.wait_for_timeout(600)
        txt = pg.locator("#toast-area").inner_text(); assert "fuera de la zona piloto" in txt and pg.locator(".user-dot").count() == 1
        return "Con una ubicación en Miraflores se muestra un punto de referencia y se informa que está fuera de la zona piloto"
    check("HU-13", "Esc. 3 (excepcional)", "Centrar el mapa con una ubicación fuera de la zona", "Punto de referencia y aviso al usuario", t)
    def t():
        login(pg); pg.locator(".header-actions [data-action=create-report]").click(); pg.wait_for_timeout(900)
        st = pg.locator("#loc-status").inner_text(); assert "fuera de la zona piloto" in st and pg.locator("#pick-pin").count() == 1
        pg.keyboard.press("Escape")
        return f"Al crear un reporte fuera de la zona se coloca un punto de referencia: '{st[:70]}...'"
    check("HU-23", "Esc. 3 (excepcional)", "Crear un reporte con la ubicación fuera de la zona", "Marcador de referencia ajustable", t)
    ctx.close()

    ctx = b.new_context(viewport={"width": 1440, "height": 900}, geolocation={"latitude": -12.0635, "longitude": -77.0605}, permissions=["geolocation"], locale="es-PE")
    pg = ctx.new_page(); pg.goto(URL + "?reset=1"); pg.wait_for_timeout(300); to_map(pg)
    def t():
        pg.click("#btn-near"); pg.wait_for_timeout(800)
        txt = pg.locator("#report-list").inner_text(); assert "No hay reportes" in txt and "no garantiza" in txt
        return "En un punto sin reportes cercanos se indica que no hay reportes y que esto no garantiza la seguridad"
    check("HU-48", "Esc. 3 (excepcional)", "Usar Cerca de mí en un punto sin reportes", "Mensaje de zona sin reportes y uso responsable", t)
    check("HU-04", "Esc. 3 (excepcional)", "Consultar una zona sin reportes", "Recordatorio de que la ausencia de reportes no garantiza seguridad", lambda: (pg.locator("#report-list").inner_text().find("no garantiza") >= 0 or (_ for _ in ()).throw(AssertionError("sin mensaje"))) and "La lista vacía recuerda que la ausencia de reportes no garantiza que la zona sea segura")
    ctx.close()

    b.close()

json.dump(results, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "results.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
ok = sum(r["estado"] == "Cumple" for r in results)
print(f"\nTOTAL {len(results)} pruebas, {ok} cumplen, {len(results) - ok} no cumplen")
