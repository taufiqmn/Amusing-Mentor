"""Opens every screen as guest, student, tutor and admin with invented data. Usage: python3 tests/screens.py OUT_DIR"""
import sys, threading, functools, http.server, pathlib
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parent.parent; out=pathlib.Path(sys.argv[1]); out.mkdir(parents=True,exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=str(root/'src'))); threading.Thread(target=srv.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{srv.server_port}/'; fake=(root/'tests/fake-supabase.js').read_text(); bad=[]; done=0
def ok(c,w):
    global done; done+=1
    if not c: bad.append(w)
Q='00000000-0000-4000-8000-000000000090'; O='00000000-0000-4000-8000-000000000030'
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    def page(who,w=390,h=844):
        c=b.new_context(viewport={'width':w,'height':h}); pg=c.new_page()
        pg.on('pageerror',lambda e:bad.append(f'{who}: {e}'))
        pg.route('**/supabase.js',lambda r:r.fulfill(body=f"window.__WHO='{who}';"+fake,content_type='text/javascript')); return pg
    def go(pg,h,name=None):
        pg.goto('about:blank'); pg.goto(base+h); pg.wait_for_timeout(450)
        t=pg.inner_text('#app'); ok('Something went wrong' not in t and 'Loading' not in t and 'undefined' not in t and 'NaN' not in t and '[object' not in t,f'{h}: {t[:150]}')
        b_=pg.inner_text('body'); ok('[object' not in b_ and '\nnull\n' not in b_,f'{h}: raw object text')
        ok(pg.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),f'{h} scrolls sideways at {pg.viewport_size}')
        if name: pg.screenshot(path=str(out/(name+'.png')),full_page=False)
        return t
    g=page('guest'); t=go(g,'#/','01-gateway-phone'); ok('Where do you study?' in t,'guest sees gateway')
    ok('Choose your campus' in go(g,'#/explore'),'courses ask for a campus first')
    t=go(g,'#/at/ewu','02-ewu-phone'); ok('Mentors at EWU' in t and 'BRACU ONLY' not in t,'EWU home hides BRACU courses')
    t=go(g,'#/explore','03-courses-phone'); ok('CSE110' in t and 'CSE111' not in t,'EWU courses only'); ok('for 24 classes' in t,'price names the classes')
    ok('Log in to ask' in go(g,'#/community'),'guest can read, not ask'); go(g,'#/question/'+Q); ok('Log in to post' in go(g,'#/requests'),'guest feed')
    go(g,'#/at/bracu'); ok('Tanvir' not in g.inner_text('#side'),'top rated stays inside one campus')
    ok('BRACU ONLY' in go(g,'#/at/bracu','04-bracu-phone'),'BRACU home'); ok(g.locator('img').count()==0,'no photos')
    go(g,'#/explore'); ok(g.locator('#q').is_visible(),'search visible on phone'); ok(g.locator('#bottomBar a').count()==5,'five tabs')
    d=page('guest',1280,860); go(d,'#/','05-gateway-desktop'); go(d,'#/at/ewu','06-ewu-desktop'); go(d,'#/at/bracu','07-bracu-desktop')
    s=page('student'); ok('Mentors at EWU' in go(s,'#/'),'member lands on own campus'); ok('EWU' in go(s,'#/at/bracu') and 'BRACU ONLY' not in s.inner_text('#app'),'member kept out of the other campus')
    t=go(s,'#/dashboard','08-activity-phone'); ok('How was CSE110' in t and 'Return to my bKash' in t,'class check and refund'); ok('another course' not in t,'credit hidden while off')
    ok('Pay the second half: ৳1,500' in t and 'Recursion from zero' in t,'second half and topic payment'); ok('Open class page' in t,'class page link')
    s.click('summary:has-text("Pay the second half")'); d2=s.locator('details[open]:has-text("second half")'); d2.locator('input').nth(0).fill('ABCD12345'); d2.locator('input').nth(1).fill('01712345678'); d2.locator('text=Submit payment').click(); s.wait_for_timeout(200); ok(s.evaluate("__CALLS.some(c=>c[1]=='submit_course_payment'&&c[2].p_trx=='ABCD12345')"),'payment sent')
    go(s,'#/dashboard'); s.click('text=Review this course'); s.select_option('details[open] select','4'); s.click('text=Send anonymous review'); s.wait_for_timeout(200); ok(s.evaluate("__CALLS.some(c=>c[1]=='review_course'&&c[2].p_rating===4)"),'review sent')
    t=go(s,'#/class/'+O,'14-class-student-phone'); ok('1 of 2' in t and '80%' in t and 'nested loops' in t and 'Class map' in t,'student progress')
    t=go(s,'#/offer/'+O,'15-offer-phone'); ok('Start free trial: 2 free classes' in t and 'Clear examples' in t and 'two halves' in t,'offer page'); t=go(s,'#/explore'); ok('Recursion from zero' in t and 'One topic' in t and 'No free trial' in t,'topic card')
    go(s,'#/dashboard'); s.click('text=Class was fine'); s.wait_for_timeout(200); ok(s.evaluate("__CALLS.some(c=>c[1]=='class_feedback'&&c[2].p_ok===true)"),'feedback sent')
    go(s,'#/dashboard'); s.click('button:has-text("Report a problem") >> nth=0'); s.fill('textarea[placeholder^="What went wrong"]','Tutor left after 20 minutes'); s.click('text=Send report'); s.wait_for_timeout(200); ok(s.evaluate("__CALLS.some(c=>c[1]=='class_feedback'&&c[2].p_ok===false)"),'problem sent')
    ok('Accept and join' in go(s,'#/requests','09-feed-phone'),'student sees offer'); s.click('button:has-text("Accept and join")'); s.wait_for_timeout(300); ok(s.evaluate("__CALLS.some(c=>c[1]=='answer_offer'&&c[2].p_accept)"),'offer accepted')
    go(s,'#/community'); s.click('summary'); s.fill('input[placeholder^="What are"]','How do arrays work?'); s.fill('textarea','I do not get indexes'); s.click('text=Ask the campus'); s.wait_for_timeout(200); ok(s.evaluate("__CALLS.some(c=>c[1]=='community_ask')"),'question asked')
    t=go(s,'#/question/'+Q,'10-question-phone'); ok('Best answer' in t and 'Tutor' in t,'answers marked'); go(s,'#/offer/'+O); go(s,'#/help'); go(s,'#/messages')
    f=page('fresh'); go(f,'#/at/ewu'); ok('Which university' in go(f,'#/community'),'new member picks a campus')
    n=page('tutor'); t=go(n,'#/balance','11-balance-phone'); ok('1,475' in t and '607.5' in t,'balance'); n.fill('input[type=number]','600'); n.click('text=Request withdrawal'); n.wait_for_timeout(200); ok(n.evaluate("__CALLS.some(c=>c[1]=='request_withdrawal'&&c[2].p_amount===600)"),'withdrawal sent')
    go(n,'#/tutor'); guide=n.locator('.modal').inner_text(); ok('You are approved' in guide,'guide text'); [n.click('.modal .btn:not(.ghost)') for _ in range(5)]; ok('Start by adding' in n.locator('.modal').inner_text(),'guide last step')
    t=go(n,'#/tutor'); ok('Class delivered' in t and 'live check' in t and 'How many paid classes' in t,'tutor tools'); n.evaluate("localStorage.setItem('am_guide_seen_00000000-0000-4000-8000-000000000011','1')"); go(n,'#/tutor','12-tutor-phone'); n.click('text=Class delivered'); n.wait_for_timeout(200); ok(n.evaluate("__CALLS.some(c=>c[1]=='mark_class_delivered')"),'class marked')
    t=go(n,'#/class/'+O,'16-class-tutor-phone'); ok('Joined 1 of 2 classes' in t and 'quiz average 80%' in t,'tutor sees performance')
    ok('Score shows after 3 reviews' in go(n,'#/ratings'),'low counts stay hidden')
    go(n,'#/tutor'); ok(not n.locator('input[placeholder="e.g. Recursion"]').is_visible(),'topic hidden for full course'); n.select_option('select:has(option[value=topic])','topic'); ok(n.locator('input[placeholder="e.g. Recursion"]').is_visible(),'topic shown')
    n.fill('input[placeholder="e.g. Recursion"]','Recursion'); n.fill('input[placeholder="Price in BDT"]','400'); n.fill('input[placeholder="e.g. 24"]','2'); n.click('text=Publish course card'); n.wait_for_timeout(300); v=n.evaluate("(__CALLS.filter(c=>c[0]=='insert'&&c[1]=='offerings')[0]||[])[2]"); ok(v and v['kind']=='topic' and v['trial_classes']==0 and v['services']==['theory'] and v['paid_classes']==2,'topic card saved: '+str(v))
    ok('You teach this' in go(n,'#/requests'),'feed match'); n.click('summary:has-text("Send an offer")'); n.fill('textarea','I can help on Sundays'); n.click('button:has-text("Send offer")'); n.wait_for_timeout(200); ok(n.evaluate("__CALLS.some(c=>c[1]=='send_offer')"),'offer sent')
    a=page('admin',1280,900); go(a,'#/admin'); a.click('button:text-is("Payments")'); a.wait_for_timeout(300); ok('ABCD1234' in a.inner_text('#app'),'payment queue'); a.click('button:text-is("Money")'); a.wait_for_timeout(300); ok('Withdrawals (1)' in a.inner_text('#app'),'admin money'); a.screenshot(path=str(out/'13-admin-money.png'))
    for tab in a.locator('.tabs .btn').all_inner_texts():
        a.click(f'.tabs button:text-is("{tab}")'); a.wait_for_timeout(200); z=a.inner_text('body'); ok('[object' not in z and '\nnull\n' not in z and 'undefined' not in z,'admin tab '+tab)
    a.click('button:text-is("Money")'); a.wait_for_timeout(300)
    a.click('button:text-is("Approve")'); a.wait_for_timeout(200); ok(a.evaluate("__CALLS.some(c=>c[1]=='review_withdrawal')"),'approve sent'); a.click('button:text-is("Users")'); a.wait_for_timeout(300); ok('Sara Khan' in a.inner_text('#app') and '1 of 3 strikes' in a.inner_text('#app'),'admin users')
    for r in ('student','tutor'):
        x=page(r,1280,860); [go(x,h) for h in ('#/','#/dashboard','#/requests','#/community','#/tutor')]
    import stage3; stage3.run(page,go,ok,out,s,n,g)
    b.close()
print(f'{done-len(bad)} of {done} screen checks passed'); [print('FAIL',x) for x in bad]; sys.exit(bool(bad))
