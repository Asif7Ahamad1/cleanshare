from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from openpyxl import Workbook
import os, tempfile, subprocess, time, urllib.request, json, csv
root=Path(__file__).resolve().parents[1];base='http://127.0.0.1:8803'
server=subprocess.Popen(['python',str(root/'serve.py'),'--port','8803'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 for _ in range(60):
  try:urllib.request.urlopen(base+'/text-tools.html',timeout=1).close();break
  except Exception:time.sleep(.1)
 else:raise RuntimeError('server failed')
 with tempfile.TemporaryDirectory() as td,sync_playwright() as p:
  tmp=Path(td)
  source=tmp/'sample.py';source.write_text('password="CANARY_PRIVATE_VALUE"\nprint("never execute")\n')
  email=tmp/'sample.eml';email.write_text('From: hidden@example.test\nSubject: PRIVATE_SUBJECT\nContent-Type: multipart/mixed\n\nContent-Disposition: attachment; filename="private.pdf"\nContent-Type: text/html\nhttps://example.test/remote\n')
  xlsx=tmp/'test.xlsx';w=Workbook();w.active.title='Visible sheet';w.active.append(['Name','Value','Formula']);w.active.append(['Alice',42,'=1+2']);w.active.append(['Bob','safe','+CSV']);hidden=w.create_sheet('SECRET_HIDDEN_SHEET');hidden.sheet_state='hidden';hidden['A1']='PRIVATE_HIDDEN';w.save(xlsx)
  browser=p.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],headless=True)
  ctx=browser.new_context(accept_downloads=True,service_workers='block',viewport={'width':1280,'height':900});page=ctx.new_page();req=[];errors=[];ctx.on('request',lambda r:req.append(r.url));page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(base+'/text-tools.html');expect(page.locator('#status')).to_contain_text('Ready')
  start=len(req);ctx.set_offline(True)
  page.locator('#redact-input').fill('alice@example.test\nSecret Person\npassword=FAKE_PRIVATE_PASSWORD');page.locator('#redact-custom').fill('Secret Person');page.locator('#redact-scan').click();expect(page.locator('#redact-summary')).to_contain_text('findings');expect(page.locator('#redact-findings')).to_contain_text('Custom literal 1');expect(page.locator('#redact-findings')).not_to_contain_text('alice@example.test');page.locator('#redact-preview').click();expect(page.locator('#redact-output')).not_to_contain_text('Secret Person');assert 'Secret Person' not in page.locator('#redact-output').input_value();assert 'alice@example.test' not in page.locator('#redact-output').input_value();expect(page.locator('#redact-download')).to_be_disabled();page.locator('#redact-reviewed').check()
  with page.expect_download() as d:page.locator('#redact-report').click()
  out=tmp/'report.json';d.value.save_as(out);assert 'Secret Person' not in out.read_text() and 'FAKE_PRIVATE_PASSWORD' not in out.read_text()
  with page.expect_download() as d:page.locator('#redact-download').click()
  out=tmp/'redacted.txt';d.value.save_as(out);assert 'alice@example.test' not in out.read_text()
  print('PASS redaction preview/review and categories-only report',flush=True)
  page.locator('#mode-code').click();page.locator('#code-files').set_input_files(str(source));page.locator('#code-run').click();expect(page.locator('#code-summary')).to_contain_text('1 file');expect(page.locator('#code-findings')).to_contain_text('Possible credential');expect(page.locator('#code-findings')).not_to_contain_text('CANARY_PRIVATE_VALUE')
  with page.expect_download() as d:page.locator('#code-report').click()
  out=tmp/'code.json';d.value.save_as(out);assert 'CANARY_PRIVATE_VALUE' not in out.read_text() and 'sample.py' not in out.read_text()
  page.locator('#mode-diff').click();page.locator('#diff-before').fill('one\ntwo\nthree');page.locator('#diff-after').fill('one\nnew\ntwo');page.locator('#diff-run').click();expect(page.locator('#diff-summary')).to_contain_text('1 added lines');expect(page.locator('#diff-output')).to_contain_text('new');expect(page.locator('#diff-output')).to_contain_text('three')
  print('PASS code indicators and line diff',flush=True)
  page.locator('#mode-table').click();page.locator('#table-input').fill('Name\tAmount\nAlice\t=1+2');page.locator('#table-build').click();expect(page.locator('#table-preview')).to_contain_text("'=1+2");expect(page.locator('#table-download')).to_be_disabled();page.locator('#table-reviewed').check()
  with page.expect_download() as d:page.locator('#table-download').click()
  out=tmp/'paste.csv';d.value.save_as(out);assert list(csv.reader(out.open()))==[['Name','Amount'],['Alice',"'=1+2"]]
  page.locator('#excel-file').set_input_files(str(xlsx));page.locator('#excel-list').click();expect(page.locator('#status')).to_contain_text('1 visible worksheet');expect(page.locator('#excel-sheet')).to_contain_text('Visible sheet');expect(page.locator('#excel-sheet')).not_to_contain_text('SECRET_HIDDEN_SHEET');page.locator('#excel-preview').click();expect(page.locator('#table-summary')).to_contain_text('2 data rows');expect(page.locator('#table-preview')).to_contain_text('[FORMULA OMITTED]');expect(page.locator('#table-preview')).not_to_contain_text('PRIVATE_HIDDEN');page.locator('#table-reviewed').check()
  with page.expect_download() as d:page.locator('#table-download').click()
  out=tmp/'excel.csv';d.value.save_as(out);rows=list(csv.reader(out.open()));assert rows==[['Name','Value','Formula'],['Alice','42','[FORMULA OMITTED]'],['Bob','safe',"'+CSV"]],rows
  page.locator('#fields-input').fill('Total: 42\nName: Alice\nOther: secret');page.locator('#fields-labels').fill('Total\nName');page.locator('#fields-run').click();expect(page.locator('#fields-output')).to_contain_text('Total (line 1): 42');expect(page.locator('#fields-output')).not_to_contain_text('secret');page.locator('#fields-reviewed').check()
  with page.expect_download() as d:page.locator('#fields-download').click()
  print('PASS reviewed pasted table, real XSLX visible values, omitted formulas, hardened CSV and labeled fields',flush=True)
  page.locator('#mode-inspect').click();page.locator('#link-input').fill('https://bank.example@evil.example/login');page.locator('#link-expected').fill('bank.example');page.locator('#link-run').click();expect(page.locator('#link-host')).to_contain_text('evil.example');expect(page.locator('#link-flags')).to_contain_text('Embedded username or password');expect(page.locator('#link-flags')).to_contain_text('differs')
  page.locator('#email-file').set_input_files(str(email));page.locator('#email-run').click();expect(page.locator('#email-flags')).to_contain_text('Attachment indicators')
  with page.expect_download() as d:page.locator('#email-report').click()
  out=tmp/'eml.json';d.value.save_as(out);assert not any(s in out.read_text() for s in ['PRIVATE_SUBJECT','private.pdf','hidden@example.test'])
  print('PASS inert URL and .eml indicators',flush=True)
  page.locator('#mode-reader').click();page.locator('#reader-title').fill('Test');page.locator('#reader-input').fill('<script>alert(1)</script>\n\nReadable paragraph');page.locator('#reader-run').click();expect(page.locator('#reader-preview')).to_contain_text('<script>alert(1)</script>');assert page.locator('#reader-preview script').count()==0;page.locator('#reader-size').click();expect(page.locator('#reader-preview')).to_have_class('reader-view large');page.locator('#reader-reviewed').check()
  with page.expect_download() as d:page.locator('#reader-download').click()
  out=tmp/'reader.html';d.value.save_as(out);assert '<script>' not in out.read_text() and '&lt;script&gt;' in out.read_text()
  print('PASS inert reading view and escaped HTML export',flush=True)
  page.locator('#mode-locker').click();page.locator('#locker-input').fill('Synthetic private note नमस्ते');page.locator('#locker-password').fill('synthetic passphrase test');page.locator('#locker-confirm').fill('synthetic passphrase test');page.locator('#locker-run').click();expect(page.locator('#status')).to_contain_text('Text encrypted',timeout=30000);cipher=page.locator('#locker-output').input_value();assert cipher.startswith('CSE1:') and 'Synthetic' not in cipher
  page.locator('#locker-mode').select_option('decrypt');page.locator('#locker-input').fill(cipher);page.locator('#locker-password').fill('wrong password');page.locator('#locker-run').click();expect(page.locator('#status')).to_contain_text('Authentication failed',timeout=30000);expect(page.locator('#locker-output')).to_have_value('');expect(page.locator('#locker-download')).to_be_disabled()
  page.locator('#locker-password').fill('synthetic passphrase test');page.locator('#locker-run').click();expect(page.locator('#locker-output')).to_have_value('Synthetic private note नमस्ते',timeout=30000)
  page.evaluate("window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))");expect(page.locator('#locker-output')).to_have_value('');expect(page.locator('#locker-password')).to_have_value('');expect(page.locator('#locker-download')).to_be_disabled()
  page.evaluate("window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))");expect(page.locator('#status')).to_contain_text('Ready')
  assert not [u for u in req[start:] if u.startswith(('http:','https:'))],req[start:];assert not errors,errors
  print('PASS authenticated text locker, wrong password no plaintext, pagehide clear and zero HTTP after load',flush=True)
  browser.close()
finally:server.terminate();server.wait(5)
