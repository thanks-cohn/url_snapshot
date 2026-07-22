#!/usr/bin/env python3
import argparse,json,os,platform,shutil,stat,sys
NAME='url_snapshot_helper'
def linux_dir(): return '/etc/opt/chrome/native-messaging-hosts'
def win_dir(): return os.path.abspath('.')
def main():
 p=argparse.ArgumentParser(description='Install URL Snapshot native host manifest for Opera')
 p.add_argument('--extension-id',required=True,help='Actual ID shown by Opera on opera://extensions')
 p.add_argument('--helper',default=os.path.abspath(os.path.join(os.path.dirname(__file__),'url_snapshot_helper.py')))
 p.add_argument('--target-dir', help='Override manifest directory; Opera documents /etc/opt/chrome/native-messaging-hosts on Linux and registry-discovered manifest paths on Windows')
 a=p.parse_args(); origin=f'chrome-extension://{a.extension_id}/'
 d=a.target_dir or (win_dir() if os.name=='nt' else linux_dir()); os.makedirs(d,exist_ok=True)
 helper=os.path.abspath(a.helper)
 if os.name!='nt': os.chmod(helper,os.stat(helper).st_mode|stat.S_IXUSR)
 manifest={'name':NAME,'description':'URL Snapshot provenance helper','path':helper,'type':'stdio','allowed_origins':[origin]}
 out=os.path.join(d,NAME+'.json')
 with open(out,'w',encoding='utf-8') as f: json.dump(manifest,f,indent=2); f.write('\n')
 print(out); print('allowed_origins:',origin)
 if os.name=='nt': print('Register HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\'+NAME+' default value to '+out)
if __name__=='__main__': main()
