"""Optional browser smoke test. Run from the repo after npm run build.

Uses a private in-memory test database and a per-run admin credential.
Requires Python Playwright and Chromium.
"""
import json
import os
import secrets
import shutil
import socket
import subprocess
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def capture(page, name, full=False):
    page.evaluate("document.fonts.ready")
    page.wait_for_timeout(160)
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), name
    if output := os.getenv("SCREENSHOTS"):
        Path(output).mkdir(parents=True,exist_ok=True)
        page.screenshot(path=Path(output)/(name + ".jpg"), quality=89, full_page=full)


def new_page(browser, width, height):
    page = browser.new_page(viewport={"width":width,"height":height},
                            reduced_motion="reduce", has_touch=width<500)
    page.set_default_timeout(5500)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type in ["warning","error"] else None)
    return page


def inspect_pages(page, language):
    for path in ["/", "/stay", "/story", "/experiences", "/contact", "/terms", "/privacy", "/faq",
                 "/residences/lake", "/residences/ridge", "/residences/pine"]:
        res=page.goto(origin+path+"?lang="+language,wait_until='load')
        assert res.ok and 'Cloudstay' in page.title()
        expect(page.locator('main h1').first).to_be_visible()
        notice = page.locator('#demo-bar span:visible')
        expect(notice).to_have_count(1)
        expect(notice).to_contain_text("提交内容会保存" if language == "zh" else "Entries are saved")
        expect(page.locator('meta[name=robots]')).to_have_attribute('content', 'noindex')
        expect(page.locator('vite-error-overlay')).to_have_count(0)
        page.evaluate("async()=>{await Promise.all(Array.from(document.images, i=>{i.loading='eager';return i.decode()}))}")
        if path=="/faq":
            page.locator("summary").first.click()
            expect(page.locator("details p").first).to_be_visible()
        name=language+"-"+(path[1:].replace("/","-") or "home")
        capture(page,name)
        if path in ["/","/story","/experiences"]:
            capture(page,name+"-full",True)
        print("OK",page.url,flush=True)


def test_search(browser, page):
    # Use plain HTML first. No scripts, no cookies and no mobile app state.
    plain = browser.new_page(java_script_enabled=False, viewport={"width": 390, "height": 844})
    plain.set_default_timeout(4000)
    for zh in (False, True):
        suffix = "?lang=zh" if zh else ""
        for path in ["/", "/experiences", "/story", "/faq", "/privacy", "/terms",
                     "/residences/lake", "/residences/ridge", "/residences/pine"]:
            url = path + suffix
            response = plain.goto(origin + url)
            assert response.ok and response.headers.get('x-robots-tag') == 'noindex'
            expect(plain.locator('main h1')).to_have_count(1)
            expect(plain.locator('main h1')).to_be_visible()
            expect(plain.locator('head link[rel=canonical]')).to_have_attribute('href', public + url)
            expect(plain.locator('head link[hreflang]')).to_have_count(3)
            expect(plain.locator('head link[rel=preload][as=image]')).to_have_count(1)
            expect(plain.locator('form')).to_have_count(0)
            graph = json.loads(plain.locator('script[type="application/ld+json"]').text_content())
            current = graph["@graph"][1]
            assert current['url'] == public + url
            assert current['name'] == plain.title()
            assert current['inLanguage'] == ('zh-CN' if zh else 'en-NZ')
            if path == '/faq':
                assert len(current['mainEntity']) == 8
                for item in current['mainEntity']:
                    answer = plain.locator('#' + item['@id'].split('#')[1])
                    assert answer.locator('summary').text_content().strip() == item['name']
                    assert answer.locator('p').text_content().strip() == item['acceptedAnswer']['text']
            if path == '/experiences':
                assert len(current['citation']) == 5
                for href in current['citation']:
                    expect(plain.locator('article a[href="' + href + '"]')).to_have_count(1)
                for anchor in ['church', 'mount-john', 'stargazing']:
                    expect(plain.locator('article #' + anchor)).to_have_count(1)
    plain.close()
    print('OK: 18 HTML views without JavaScript, visible FAQ answers and guide sources match JSON-LD')

    def check_head(url, lang):
        expect(page.locator('html')).to_have_attribute('lang', lang)
        expect(page.locator('link[rel=canonical]')).to_have_attribute('href', public + url)
        expect(page.locator('meta[property="og:url"]')).to_have_attribute('content', public + url)
        expect(page.locator('meta[name=robots]')).to_have_attribute('content', 'noindex')
        expect(page.locator('script[type="application/ld+json"]')).to_have_count(1)
        assert json.loads(page.locator('script[type="application/ld+json"]').text_content())['@graph'][1]['name'] == page.title()

    page.goto(origin + '/experiences?ref=https://example.org/?a=b&lang=zh')
    check_head('/experiences?lang=zh', 'zh-CN')
    page.goto(origin + '/?utm_source=test')
    page.locator('.compareHomes a').click()
    expect(page.locator('#choose-a-home')).to_have_attribute('open', '')
    check_head('/faq', 'en-NZ')
    page.locator('#choose-a-home a[href="/residences/lake"]').click()
    check_head('/residences/lake', 'en-NZ')
    page.locator('header .language > button').click()
    page.get_by_role('button', name='简体中文', exact=True).click()
    check_head('/residences/lake?lang=zh', 'zh-CN')
    page.go_back()
    check_head('/residences/lake', 'en-NZ')
    page.locator('header nav a[href="/experiences"]').click()
    page.locator('.journalStops a[href$="#stargazing"]').click()
    check_head('/experiences', 'en-NZ')
    expect(page.locator('#stargazing')).to_be_in_viewport()
    page.locator('header .language > button').click()
    page.get_by_role('button', name='简体中文', exact=True).click()
    check_head('/experiences?lang=zh', 'zh-CN')
    assert page.url.endswith('/experiences?lang=zh#stargazing')
    page.reload()
    check_head('/experiences?lang=zh', 'zh-CN')
    expect(page.locator('#stargazing')).to_be_in_viewport()
    print('OK: FAQ anchors, residence, language switch, Back, stargazing and reload metadata')


def test_hero(page):
    page.goto(origin+"/?lang=zh")
    video = page.locator(".hero video")
    toggle = page.locator(".filmToggle")
    expect(toggle).to_have_accessible_name("播放影片")
    assert video.evaluate("v => v.paused && !v.autoplay")
    toggle.click()
    expect(toggle).to_have_accessible_name("暂停影片")
    page.wait_for_function("document.querySelector('video').currentTime > 0.25")
    assert video.evaluate("v => !v.loop && v.playsInline && v.muted && v.videoWidth > 0")
    toggle.click()
    expect(toggle).to_have_accessible_name("播放影片")
    page.locator(".hero .slides button").last.click()
    expect(video).to_have_attribute("src", "/films/ridge.mp4")
    assert video.evaluate("v => v.paused && !v.autoplay")
    page.emulate_media(reduced_motion="no-preference")
    page.goto(origin+"/?lang=en")
    expect(toggle).to_have_accessible_name("Pause film")
    sequence = ("lake", "ridge", "pine", "lake")
    for i, name in enumerate(sequence):
        expect(video).to_have_attribute("src", "/films/"+name+".mp4")
        page.wait_for_function("document.querySelector('video').currentTime > 0.25")
        assert video.evaluate("v => !v.paused && v.autoplay && v.muted")
        expect(page.locator(".hero img.landscape.active")).to_have_count(1)
        expect(page.locator(".hero img.landscape.active."+name)).to_be_visible()
        expect(page.locator(".hero .slides > span").first).to_contain_text(f"0{i % 3 + 1}")
        if i < len(sequence) - 1:
            # Seek close to the end and let the browser emit the actual ended event.
            video.evaluate("v => { v.currentTime = v.duration - 0.2 }")
    page.locator("header .creamButton").click()
    expect(page.locator("dialog")).to_be_visible()
    page.wait_for_function("document.querySelector('video').paused")
    page.locator("dialog .dismiss").click()
    expect(toggle).to_have_accessible_name("Pause film")
    page.emulate_media(reduced_motion="reduce")
    expect(toggle).to_have_accessible_name("Play film")
    print("OK: automatic three-film cycle, motion preferences, pause, slides and booking drawer")


def test_booking(guest,office,token):
    email="example@example.org"
    guest.goto(origin+"/?lang=zh")
    guest.locator(".bar .checkIn button").click()
    guest.locator(".month button").last.click()
    guest.locator(".days button").nth(6).click()
    guest.locator(".days button").nth(8).click()
    guest.locator(".search").click()
    guest.locator(".room.option").first.click()
    expect(guest.locator(".total")).to_contain_text("1,360")
    guest.locator("dialog input[name=name]").fill("样例住客")
    guest.locator("dialog input[name=email]").fill(email)
    guest.locator("dialog form button").click()
    expect(guest.locator(".success")).to_contain_text("CS-")
    ref=guest.locator(".success strong").inner_text()
    capture(guest,"mobile-receipt")
    guest.context.grant_permissions(["clipboard-read","clipboard-write"],origin=origin)
    guest.locator(".reference button").click()
    expect(guest.locator(".reference button")).to_have_text("已复制")
    assert guest.evaluate("navigator.clipboard.readText()") == ref
    guest.locator(".success a").click()
    expect(guest.locator("input[name=reference]")).to_have_value(ref)
    assert ref not in guest.url and email not in guest.url
    guest.locator("input[name=email]").fill(email)
    guest.locator(".guestContent form button").click()
    expect(guest.locator("dd[role=status]")).to_have_text("待确认")
    office.goto(origin+"/admin")
    office.locator("#office-token").fill(token)
    office.locator("form button").click()
    expect(office.locator(".ofs-summary")).to_contain_text(ref)
    capture(office,"admin")
    office.locator(".ofs-summary button").first.click()
    office.get_by_role("button",name="确认预订",exact=True).click()
    office.get_by_role("button",name="确定接受",exact=True).click()
    expect(office.locator(".ofs-notice")).to_be_visible()
    guest.locator(".resultActions button").first.click()
    expect(guest.locator("dd[role=status]")).to_have_text("已确认")
    capture(guest,"mobile-stay")
    guest.get_by_role("button",name="取消预订",exact=True).click()
    guest.get_by_role("button",name="确认取消预订",exact=True).click()
    expect(guest.locator("dd[role=status]")).to_have_text("已取消")
    guest.locator(".helpFoot a").click()
    guest.locator("input[name=name]").fill("样例住客")
    guest.locator("input[name=email]").fill(email)
    guest.locator("textarea").fill("如何安排三人的住宿？")
    guest.locator(".guestContent form button").click()
    expect(guest.locator(".guestContent [role=status]")).to_be_visible()
    office.locator(".ofs-heading button").click()
    office.get_by_role("button",name="住客咨询",exact=True).click()
    expect(office.locator(".ofs-work")).to_contain_text("如何安排三人的住宿")
    print("OK: booking, approval, lookup, cancellation and inquiry")


def test_price_change(guest,token):
    # The same dates must be bookable again after cancellation.
    guest.locator("header .creamButton").click()
    guest.locator(".room.option").first.click()
    expect(guest.locator(".total")).to_contain_text("1,360")
    update=guest.request.post(origin+"/api/admin",headers={"Authorization":"Bearer "+token},
                 data={"action":"rate","houseId":"lake","nightlyNZD":735})
    assert update.ok
    guest.locator("dialog input[name=name]").fill("测试")
    guest.locator("dialog input[name=email]").fill("another@example.org")
    first=len(errors)
    with guest.expect_response("**/api/bookings") as result:
        guest.locator("dialog form button").click()
    assert result.value.status==412
    expect(guest.locator("dialog [role=alert]")).to_contain_text("房价已变更")
    expect(guest.locator("dialog [role=alert]")).to_be_in_viewport()
    expect(guest.locator(".total")).to_contain_text("1,470")
    expect(guest.locator("dialog input[name=name]")).to_have_value("测试")
    guest.locator("dialog form button").click()
    expect(guest.locator(".success")).to_contain_text("1,470")
    errors[first:]=[msg for msg in errors[first:] if "412" not in msg]
    print("OK: released nights, new rate disclosure and resubmission")


if __name__=="__main__":
    errors=[]
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=sock.getsockname()[1]
    origin=f"http://127.0.0.1:{port}"
    public = 'https://cloudstay.co.nz'
    token=secrets.token_hex(32)
    process=subprocess.Popen(["node","server/start.mjs"],stdout=subprocess.PIPE,
        env={**os.environ,"CLOUDSTAY_DB":":memory:", "PORT":str(port),"CLOUDSTAY_ADMIN_TOKEN":token,
             "CLOUDSTAY_HOST":"127.0.0.1","PUBLIC_ORIGIN":public,"CLOUDSTAY_SEARCH":"preview"})
    try:
        assert b'listening' in process.stdout.readline()
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=shutil.which("chromium"),headless=True)
            desktop=new_page(browser,1440,900)
            mobile=new_page(browser,390,844)
            test_hero(mobile)
            test_booking(mobile,desktop,token)
            test_price_change(mobile,token)
            restore=mobile.request.post(origin+"/api/admin",headers={"Authorization":"Bearer "+token},
                 data={"action":"rate","houseId":"lake","nightlyNZD":680})
            assert restore.ok
            if not os.getenv("FLOW_ONLY"):
                test_search(browser, desktop)
                inspect_pages(desktop,"en")
                inspect_pages(mobile,"zh")
            browser.close()
        assert not errors, errors
    finally:
        process.terminate()
        process.wait()
