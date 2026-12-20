'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useAppStore } from '@/lib/store';
import { apiRequest, getDomainUrl, getBaseDomain, getApiBase } from '@/lib/api';
import { useTeamRole } from '@/lib/rbac';
import {
  HardDrive, Plus, Folder, File as FileIcon, FileText, FileImage, FileArchive,
  ArrowLeft, ArrowUpDown, Loader2, Upload, CloudUpload, Trash2,
  Copy, Check, Eye, EyeOff, Download, Code, Link2, Search, Lock, Globe,
  RefreshCw, KeyRound, Settings, ShieldAlert, X
} from 'lucide-react';
import { useDialog } from './CustomDialogProvider';
import { PageHeader, StatCard, StatusBadge, SubNavTabs, EmptyState } from './ui';

type BucketSubTab = 'objects' | 'keys' | 'sdk' | 'settings';

export default function StorageTab() {
  const { activeTeam, user, bucketsCache: buckets, setBucketsCache: setBuckets, billingCache: billing, setBillingCache: setBilling } = useAppStore();
  const { confirm, alert } = useDialog();
  const { canWrite, canDelete } = useTeamRole();

  const [loading, setLoading] = useState(buckets === null);
  const [billingLoading, setBillingLoading] = useState(billing === null);

  const [createOpen, setCreateOpen] = useState(false);
  const [folderCreateOpen, setFolderCreateOpen] = useState(false);
  const [bucketName, setBucketName] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [bucketSearch, setBucketSearch] = useState('');

  const [activeBucket, setActiveBucket] = useState<any | null>(null);
  const [bucketTab, setBucketTab] = useState<BucketSubTab>('objects');
  const activeBucketIdRef = useRef<string | null>(null);
  activeBucketIdRef.current = activeBucket?.id ?? null;
  const [files, setFiles] = useState<any[]>([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [currentPrefix, setCurrentPrefix] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortAsc, setSortAsc] = useState(true);

  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [previewFile, setPreviewFile] = useState<any | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [showSecret, setShowSecret] = useState(false);
  const [rotatingS3, setRotatingS3] = useState(false);
  const [sdkLanguage, setSdkLanguage] = useState<'curl' | 'node' | 'python' | 'go' | 'rust'>('curl');
  const [copiedText, setCopiedText] = useState<string | null>(null);

  const [s3Credentials, setS3Credentials] = useState<{
    bucketId: string;
    bucketName: string;
    physicalBucketName: string;
    endpoint: string;
    region: string;
    accessKey: string;
    secretKey: string;
    forcePathStyle: boolean;
    sizeLimitBytes: number;
    sizeUsedBytes: number;
    sizeLimitFormatted: string;
    isPublic: boolean;
  } | null>(null);
  const [teamApiKey, setTeamApiKey] = useState<string>('');

  const fetchBuckets = async () => {
    if (!activeTeam) return;
    if (!buckets) setLoading(true);
    try { setBuckets(await apiRequest(`/storage/buckets?teamId=${activeTeam.id}`)); }
    catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const fetchFiles = async (bucketId: string, prefix = '') => {
    setFilesLoading(true);
    try { setFiles(await apiRequest(`/storage/buckets/${bucketId}/files?prefix=${prefix}`)); }
    catch (err) { console.error(err); }
    finally { setFilesLoading(false); }
  };

  const fetchCredentials = async (bucketId: string) => {
    try {
      const creds = await apiRequest(`/storage/buckets/${bucketId}/credentials`);
      setS3Credentials(creds);
    } catch (err) {
      console.error('Failed to load S3 credentials:', err);
    }

    if (activeTeam) {
      try {
        const keys = await apiRequest(`/teams/${activeTeam.id}/keys`);
        if (Array.isArray(keys) && keys.length > 0) {
          const serviceOrAnon = keys.find((k: any) => k.role === 'SERVICE_ROLE' || k.role === 'ANON');
          if (serviceOrAnon?.key) {
            setTeamApiKey(serviceOrAnon.key);
          }
        }
      } catch (err) {
        console.error('Failed to load team API keys:', err);
      }
    }
  };

  /**
   * Rotates S3 access and secret keys for the initiating bucket, discarding stale responses if switched.
   */
  const handleRotateS3Credentials = async () => {
    if (!activeBucket || rotatingS3) return;
    const initiatingBucketId = activeBucket.id;
    const confirmed = await confirm({
      title: 'Rotate S3 Credentials',
      message: `Generating a new Access Key and Secret Key for "${activeBucket.name}" will immediately revoke the current MinIO keys. Update all S3 clients using this bucket. Continue?`,
      confirmText: 'Rotate S3 Keys',
      isDanger: true,
    });
    if (!confirmed) return;

    setRotatingS3(true);
    try {
      const updated = await apiRequest(`/storage/buckets/${initiatingBucketId}/rotate-credentials`, {
        method: 'POST',
      });
      if (updated?.bucketId === activeBucketIdRef.current && activeBucketIdRef.current === initiatingBucketId) {
        setS3Credentials(updated);
        setShowSecret(true);
      }
      alert({
        title: updated.synced === false ? 'S3 Keys Rotated (MinIO Sync Note)' : 'S3 Credentials Rotated',
        message:
          updated.synced === false
            ? 'Credentials rotated in KH Cloud, but MinIO admin CLI could not be reached. Retry or check MinIO container status.'
            : 'New Access Key and Secret Key are active and old keys have been revoked.',
        type: updated.synced === false ? 'warning' : 'success',
      });
    } catch (err: any) {
      alert({
        title: 'Rotation Failed',
        message: err.message || 'Failed to rotate S3 credentials.',
        type: 'error',
      });
    } finally {
      setRotatingS3(false);
    }
  };

  const fetchBillingInfo = async () => {
    if (!activeTeam) return;
    if (!billing) setBillingLoading(true);
    try { setBilling(await apiRequest(`/billing?teamId=${activeTeam.id}`)); }
    catch { setBilling({ subscription: { planId: 'hobby' } }); }
    finally { setBillingLoading(false); }
  };

  useEffect(() => { fetchBuckets(); fetchBillingInfo(); }, [activeTeam]);
  useEffect(() => {
    if (activeBucket) {
      fetchFiles(activeBucket.id, currentPrefix);
      fetchCredentials(activeBucket.id);
    } else {
      setS3Credentials(null);
    }
  }, [activeBucket, currentPrefix]);

  const handleOpenBucket = (bucket: any) => {
    setActiveBucket(bucket);
    setBucketTab('objects');
    setCurrentPrefix('');
    setSearchQuery('');
  };

  const handleBackToBuckets = () => {
    setActiveBucket(null);
    setBucketTab('objects');
    setCurrentPrefix('');
    setSearchQuery('');
  };

  const handleCreateBucket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) {
      alert({ title: 'Permission Denied', message: 'You need Developer or higher role to create buckets.', type: 'error' });
      return;
    }
    if (!bucketName.trim() || !activeTeam) return;
    try {
      await apiRequest('/storage/buckets', { method: 'POST', body: JSON.stringify({ name: bucketName, isPublic, teamId: activeTeam.id }) });
      setBucketName(''); setIsPublic(false); setCreateOpen(false);
      fetchBuckets();
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to create bucket.', type: 'error' });
    }
  };

  const handleDeleteBucket = async (id: string) => {
    if (!canDelete) {
      alert({ title: 'Permission Denied', message: 'Only Team Admins or Owners can delete buckets.', type: 'error' });
      return;
    }
    if (!activeTeam) return;
    const confirmed = await confirm({
      title: 'Delete Bucket',
      message: 'Delete this bucket permanently?',
      confirmText: 'Delete Bucket',
      isDanger: true,
    });
    if (!confirmed) return;
    try {
      await apiRequest(`/storage/buckets/${id}?teamId=${activeTeam.id}`, { method: 'DELETE' });
      if (activeBucket?.id === id) {
        handleBackToBuckets();
      }
      fetchBuckets();
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to delete bucket. It must be empty first.', type: 'error' });
    }
  };

  const getUploadApiBase = () => {
    return getApiBase();
  };

  const handleUploadFiles = async (fileList: FileList) => {
    if (!canWrite) {
      alert({ title: 'Permission Denied', message: 'You need Developer or higher role to upload files.', type: 'error' });
      return;
    }
    if (!activeBucket || !activeTeam || fileList.length === 0) return;
    setUploading(true);
    const apiBase = getUploadApiBase();
    try {
      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        const formData = new FormData();
        formData.append('file', file);
        const key = currentPrefix ? `${currentPrefix}${file.name}` : file.name;
        const res = await fetch(`${apiBase}/storage/buckets/${activeBucket.id}/upload?key=${encodeURIComponent(key)}&teamId=${activeTeam.id}`, {
          method: 'POST',
          headers: {
            ...(user?.id ? { 'x-user-id': user.id } : {}),
            ...(activeTeam?.id ? { 'x-team-id': activeTeam.id } : {}),
          },
          body: formData,
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.message || `Failed to upload ${file.name}`);
        }
      }
      fetchFiles(activeBucket.id, currentPrefix);
      fetchCredentials(activeBucket.id);
      fetchBuckets();
    } catch (err: any) {
      alert({ title: 'Upload Failed', message: err.message || 'Failed to upload files.', type: 'error' });
    } finally {
      setUploading(false);
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) {
      alert({ title: 'Permission Denied', message: 'You need Developer or higher role to create folders.', type: 'error' });
      return;
    }
    if (!newFolderName.trim() || !activeBucket || !activeTeam) return;
    setUploading(true);
    const apiBase = getUploadApiBase();
    try {
      const folderKey = currentPrefix ? `${currentPrefix}${newFolderName.trim()}/` : `${newFolderName.trim()}/`;
      const blob = new Blob([''], { type: 'text/plain' });
      const file = new File([blob], '.placeholder', { type: 'text/plain' });
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch(`${apiBase}/storage/buckets/${activeBucket.id}/upload?key=${encodeURIComponent(folderKey)}&teamId=${activeTeam.id}`, {
        method: 'POST',
        headers: {
          ...(user?.id ? { 'x-user-id': user.id } : {}),
          ...(activeTeam?.id ? { 'x-team-id': activeTeam.id } : {}),
        },
        body: formData,
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || 'Failed to create folder');
      }
      setNewFolderName('');
      setFolderCreateOpen(false);
      setBucketTab('objects');
      fetchFiles(activeBucket.id, currentPrefix);
    } catch (err: any) {
      alert({ title: 'Folder Creation Failed', message: err.message || 'Failed to create folder.', type: 'error' });
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteFile = async (key: string) => {
    if (!canWrite) {
      alert({ title: 'Permission Denied', message: 'You need Developer or higher role to delete files.', type: 'error' });
      return;
    }
    if (!activeBucket || !activeTeam) return;
    const confirmed = await confirm({
      title: 'Delete File',
      message: `Delete "${key}" permanently?`,
      confirmText: 'Delete File',
      isDanger: true,
    });
    if (!confirmed) return;
    try {
      await apiRequest(`/storage/buckets/${activeBucket.id}/files?key=${encodeURIComponent(key)}&teamId=${activeTeam.id}`, { method: 'DELETE' });
      fetchFiles(activeBucket.id, currentPrefix);
      fetchCredentials(activeBucket.id);
      fetchBuckets();
    } catch (err: any) {
      console.error(err);
      alert({ title: 'Error', message: err.message || 'Failed to delete file.', type: 'error' });
    }
  };

  const handleOpenPreview = async (file: any) => {
    setPreviewFile(file);
    try {
      const res = await apiRequest(`/storage/buckets/${activeBucket.id}/presigned?key=${encodeURIComponent(file.key)}`);
      setPreviewUrl(res.url);
    } catch { setPreviewUrl(''); }
  };

  const handleCopy = (str: string, label: string) => {
    navigator.clipboard.writeText(str);
    setCopiedText(label);
    setTimeout(() => setCopiedText(null), 2000);
  };

  const handleCopyDirectLink = async (item: any) => {
    if (activeBucket.isPublic) {
      const base = getDomainUrl('storage');
      handleCopy(`${base}/${activeTeam?.id || activeBucket.teamId}/${activeBucket.name}/${item.key}`, item.key);
    } else {
      try {
        const res = await apiRequest(`/storage/buckets/${activeBucket.id}/presigned?key=${encodeURIComponent(item.key)}&expiresIn=86400`);
        handleCopy(res.url, item.key);
      } catch {
        alert({ title: 'Error', message: 'Failed to generate presigned URL.', type: 'error' });
      }
    }
  };

  const formatBytes = (bytes: string | number) => {
    const num = typeof bytes === 'string' ? parseInt(bytes, 10) : bytes;
    if (isNaN(num) || num <= 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.min(sizes.length - 1, Math.floor(Math.log(num) / Math.log(k)));
    return `${parseFloat((num / Math.pow(k, i)).toFixed(num >= k * k ? 1 : 2))} ${sizes[i]}`;
  };

  const formatModifiedDate = (raw?: string) => {
    if (!raw) return '—';
    const d = new Date(raw);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const getFileTypeIcon = (item: any) => {
    if (item.isFolder) {
      return <Folder size={15} className="text-[#4B5563] shrink-0" />;
    }
    const ct = (item.contentType || '').toLowerCase();
    const name = (item.name || '').toLowerCase();
    if (ct.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg|ico)$/.test(name)) {
      return <FileImage size={15} className="text-[#0051C3] shrink-0" />;
    }
    if (ct.includes('zip') || ct.includes('gzip') || ct.includes('tar') || /\.(zip|tar|gz|tgz|rar|7z)$/.test(name)) {
      return <FileArchive size={15} className="text-[#0051C3] shrink-0" />;
    }
    if (ct.includes('pdf') || ct.startsWith('text/') || /\.(pdf|txt|md|json|csv|xml)$/.test(name)) {
      return <FileText size={15} className="text-[#0051C3] shrink-0" />;
    }
    return <FileIcon size={15} className="text-[#0051C3] shrink-0" />;
  };

  const getDisplayItems = () => {
    const currentLevelKeys = new Set<string>();
    const displayFiles: any[] = [];
    files.forEach((f) => {
      const relKey = currentPrefix ? f.key.substring(currentPrefix.length) : f.key;
      const parts = relKey.split('/');
      if (parts.length > 1) {
        const folderKey = currentPrefix ? `${currentPrefix}${parts[0]}/` : `${parts[0]}/`;
        if (!currentLevelKeys.has(folderKey)) {
          currentLevelKeys.add(folderKey);
          displayFiles.push({ key: folderKey, name: parts[0], isFolder: true, updatedAt: f.updatedAt });
        }
      } else if (relKey && relKey !== '.placeholder') {
        displayFiles.push({ ...f, name: relKey, isFolder: false });
      }
    });

    const filtered = searchQuery.trim()
      ? displayFiles.filter((item) => item.name.toLowerCase().includes(searchQuery.toLowerCase()))
      : displayFiles;

    return [...filtered].sort((a, b) => {
      if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1;
      const cmp = a.name.localeCompare(b.name);
      return sortAsc ? cmp : -cmp;
    });
  };

  const getBreadcrumbs = () => {
    if (!currentPrefix) return [];
    const parts = currentPrefix.split('/').filter(Boolean);
    let cumulative = '';
    return parts.map((p) => { cumulative += p + '/'; return { name: p, prefix: cumulative }; });
  };

  const getSdkSnippet = () => {
    const bName = activeBucket?.name || 'assets-bucket';
    const physicalBucket = s3Credentials?.physicalBucketName || bName;
    const teamId = activeTeam?.id || 'TEAM_ID';
    const s3Endpoint = s3Credentials?.endpoint || getDomainUrl('s3');
    const cdnEndpoint = getDomainUrl('storage');
    const apiBase = getUploadApiBase();
    const accessKey = s3Credentials?.accessKey || 'YOUR_ACCESS_KEY';
    const secretKey = s3Credentials?.secretKey || 'YOUR_SECRET_KEY';
    const apiKey = teamApiKey || 'YOUR_TEAM_API_KEY';
    const region = s3Credentials?.region || 'us-east-1';

    if (sdkLanguage === 'curl') {
      return `# 1. Upload via REST API with Team API Key:\ncurl -X POST "${apiBase}/storage/buckets/${activeBucket?.id}/upload?key=avatar.png&teamId=${teamId}" \\\n  -H "apikey: ${apiKey}" \\\n  -F "file=@avatar.png"\n\n# 2. Download Private File (API Key):\ncurl -O "${apiBase}/storage/buckets/${activeBucket?.id}/download?key=avatar.png&apikey=${apiKey}"\n\n# 3. Direct Public CDN Link (if public):\ncurl ${cdnEndpoint}/${teamId}/${bName}/avatar.png -o avatar.png`;
    }

    if (sdkLanguage === 'node') {
      return `// Node.js Native S3 Client (AWS SDK v3)\n// npm install @aws-sdk/client-s3\nimport { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';\nimport { readFileSync } from 'fs';\n\nconst s3 = new S3Client({\n  endpoint: '${s3Endpoint}',\n  region: '${region}',\n  credentials: {\n    accessKeyId: '${accessKey}',\n    secretAccessKey: '${secretKey}',\n  },\n  forcePathStyle: true, // Required for MinIO\n});\n\n// 1. Upload to your Storage (bucket: ${physicalBucket})\nawait s3.send(new PutObjectCommand({\n  Bucket: '${physicalBucket}',\n  Key: 'avatar.png',\n  Body: readFileSync('./avatar.png'),\n  ContentType: 'image/png',\n}));\n\n// 2. Download Object\nconst res = await s3.send(new GetObjectCommand({\n  Bucket: '${physicalBucket}',\n  Key: 'avatar.png',\n}));`;
    }

    if (sdkLanguage === 'python') {
      return `# Python Native S3 Client (Boto3)\n# pip install boto3\nimport boto3\n\ns3 = boto3.client(\n    's3',\n    endpoint_url='${s3Endpoint}',\n    aws_access_key_id='${accessKey}',\n    aws_secret_access_key='${secretKey}',\n    region_name='${region}'\n)\n\n# 1. Upload to your Storage (bucket: ${physicalBucket})\nwith open('avatar.png', 'rb') as f:\n    s3.upload_fileobj(f, '${physicalBucket}', 'avatar.png')\n\n# 2. Download File\ns3.download_file('${physicalBucket}', 'avatar.png', 'downloaded.png')`;
    }

    if (sdkLanguage === 'go') {
      return `// Go Native S3 Client (aws-sdk-go-v2)\n// go get github.com/aws/aws-sdk-go-v2/service/s3\ncfg, _ := config.LoadDefaultConfig(context.TODO(),\n    config.WithCredentialsProvider(credentials.NewStaticCredentialsProvider(\n        "${accessKey}",\n        "${secretKey}",\n        "",\n    )),\n    config.WithRegion("${region}"),\n)\n\nclient := s3.NewFromConfig(cfg, func(o *s3.Options) {\n    o.BaseEndpoint = aws.String("${s3Endpoint}")\n    o.UsePathStyle = true\n})\n\n// 1. Upload to your Storage (bucket: ${physicalBucket})\nclient.PutObject(context.TODO(), &s3.PutObjectInput{\n    Bucket: aws.String("${physicalBucket}"),\n    Key:    aws.String("avatar.png"),\n    Body:   fileReader,\n})`;
    }

    return `// Rust Native S3 Client (aws-sdk-s3)\nlet config = aws_sdk_s3::config::Builder::new()\n    .endpoint_url("${s3Endpoint}")\n    .region(aws_sdk_s3::config::Region::new("${region}"))\n    .credentials_provider(aws_sdk_s3::config::Credentials::new(\n        "${accessKey}",\n        "${secretKey}",\n        None,\n        None,\n        "static",\n    ))\n    .force_path_style(true)\n    .build();\n\nlet client = aws_sdk_s3::Client::from_conf(config);\n\n// Upload to your Storage (bucket: ${physicalBucket})\nclient.put_object()\n    .bucket("${physicalBucket}")\n    .key("avatar.png")\n    .body(ByteStream::from(bytes))\n    .send().await?;`;
  };

  const displayItems = getDisplayItems();
  const bucketList = buckets || [];
  const filteredBuckets = bucketSearch.trim()
    ? bucketList.filter((b: any) => b.name.toLowerCase().includes(bucketSearch.toLowerCase()))
    : bucketList;
  const totalObjectsCount = bucketList.reduce((acc: number, b: any) => acc + Number(b.fileCount || 0), 0);
  const totalStorageUsed = bucketList.reduce((acc: number, b: any) => acc + Number(b.sizeUsed || 0), 0);

  const usedBytes = s3Credentials?.sizeUsedBytes ?? Number(activeBucket?.sizeUsed || 0);
  const limitBytes = s3Credentials?.sizeLimitBytes || 5 * 1024 * 1024 * 1024;
  const limitLabel = s3Credentials?.sizeLimitFormatted || '5 GB';
  const usagePct = limitBytes > 0 ? Math.min(100, usedBytes > 0 ? Math.max(2, (usedBytes / limitBytes) * 100) : 0) : 0;
  const activeRegion = s3Credentials?.region || 'us-east-1';
  const objectCountDisplay = Math.max(
    Number(activeBucket?.fileCount || 0),
    displayItems.filter((i) => !i.isFolder).length
  );

  return (
    <div className="cf-page">
      <PageHeader
        title={activeBucket ? activeBucket.name : 'Object Storage'}
        subtitle={
          activeBucket
            ? `S3-compatible bucket · ${limitLabel} quota · ${activeRegion}`
            : 'S3-compatible managed object storage buckets with per-bucket access keys.'
        }
        badge={
          activeBucket ? (
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                activeBucket.isPublic
                  ? 'bg-[#DCFCE7] text-[#15803D]'
                  : 'bg-[#F3F4F6] text-[#4B5563]'
              }`}
            >
              {activeBucket.isPublic ? 'Public' : 'Private'}
            </span>
          ) : undefined
        }
        actions={
          !activeBucket ? (
            <>
              <button
                type="button"
                onClick={fetchBuckets}
                className="cf-btn-secondary"
              >
                <RefreshCw size={14} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                disabled={!canWrite}
                className="cf-btn-primary"
              >
                <Plus size={14} />
                <span>Create Bucket</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleBackToBuckets}
                className="cf-btn-secondary"
              >
                <ArrowLeft size={14} />
                <span>All Buckets</span>
              </button>
              <button
                type="button"
                onClick={() => setFolderCreateOpen(true)}
                disabled={!canWrite}
                className="cf-btn-secondary"
              >
                <Plus size={14} />
                <span>New Folder</span>
              </button>
              <input
                type="file"
                multiple
                ref={fileInputRef}
                onChange={(e) => { if (e.target.files) handleUploadFiles(e.target.files); }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading || !canWrite}
                className="cf-btn-primary"
              >
                {uploading ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                <span>{uploading ? 'Uploading...' : 'Upload File'}</span>
              </button>
            </>
          )
        }
      />

      {activeBucket && (
        <SubNavTabs
          items={[
            { id: 'objects', label: 'Objects' },
            { id: 'keys', label: 'Access Keys & S3' },
            { id: 'sdk', label: 'SDK Integration' },
            { id: 'settings', label: 'Settings' },
          ]}
          activeId={bucketTab}
          onChange={(id) => setBucketTab(id as BucketSubTab)}
        />
      )}

      {/* Content */}
      <div className="cf-page-content space-y-5">
        {billingLoading || loading ? (
          <div className="flex items-center justify-center py-24 gap-3 text-[#6B7280]">
            <Loader2 size={18} className="animate-spin text-[#F6821F]" />
            <span className="text-[13px]">Loading storage...</span>
          </div>
        ) : !activeBucket ? (
          <>
            {/* Overview KPI Strip */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <StatCard
                label="Total Buckets"
                value={bucketList.length}
                hint="S3-compatible isolated buckets"
                icon={<HardDrive size={15} />}
              />
              <StatCard
                label="Stored Objects"
                value={totalObjectsCount}
                hint="Files across all buckets"
                icon={<FileIcon size={15} />}
              />
              <StatCard
                label="Storage Used"
                value={formatBytes(totalStorageUsed)}
                hint={`Endpoint: storage.${getBaseDomain()}`}
                icon={<CloudUpload size={15} />}
              />
            </div>

            {/* Buckets Table Card */}
            {bucketList.length === 0 ? (
              <EmptyState
                icon={<HardDrive size={22} />}
                title="No storage buckets yet"
                description="Create S3-compatible object storage buckets for static assets, media uploads, and backups."
                action={
                  <button
                    type="button"
                    onClick={() => setCreateOpen(true)}
                    disabled={!canWrite}
                    className="cf-btn-primary"
                  >
                    <Plus size={14} />
                    <span>Create first bucket</span>
                  </button>
                }
              />
            ) : (
              <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                <div className="px-4 py-3 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
                  <div className="text-[14px] font-semibold text-[#1D1F20]">
                    Storage Buckets <span className="text-[#6B7280] font-normal">({filteredBuckets.length})</span>
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9CA3AF]" />
                    <input
                      type="text"
                      value={bucketSearch}
                      onChange={(e) => setBucketSearch(e.target.value)}
                      placeholder="Search buckets..."
                      className="cf-input h-8 pl-9 pr-3 text-[13px]"
                    />
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="cf-table">
                    <thead>
                      <tr>
                        <th>Bucket Name</th>
                        <th>Access</th>
                        <th>Objects</th>
                        <th>Size Used</th>
                        <th className="text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredBuckets.map((b: any) => (
                        <tr key={b.id} className="hover:bg-[#FAFBFB] transition-colors">
                          <td>
                            <button
                              type="button"
                              onClick={() => handleOpenBucket(b)}
                              className="flex items-center gap-3 text-left group"
                            >
                              <div className="w-8 h-8 rounded-md bg-[#FFF4ED] border border-[#F6821F]/20 flex items-center justify-center shrink-0">
                                <HardDrive size={14} className="text-[#F6821F]" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-[13.5px] font-semibold text-[#0051C3] group-hover:underline truncate">
                                  {b.name}
                                </div>
                                <div className="text-[11px] text-[#6B7280] font-mono truncate">
                                  storage.{getBaseDomain()}
                                </div>
                              </div>
                            </button>
                          </td>
                          <td>
                            <StatusBadge tone={b.isPublic ? 'green' : 'neutral'}>
                              {b.isPublic ? 'Public Read' : 'Private'}
                            </StatusBadge>
                          </td>
                          <td className="tabular-nums text-[#374151]">
                            {b.fileCount || 0} {Number(b.fileCount || 0) === 1 ? 'file' : 'files'}
                          </td>
                          <td className="tabular-nums text-[#374151]">
                            {formatBytes(b.sizeUsed || 0)}
                          </td>
                          <td className="text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleOpenBucket(b)}
                                className="cf-btn-secondary cf-btn-sm text-[#0051C3]"
                              >
                                Manage &rarr;
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteBucket(b.id)}
                                disabled={!canDelete}
                                title="Delete bucket"
                                className="w-7 h-7 rounded-md inline-flex items-center justify-center text-[#6B7280] hover:text-[#DC2626] hover:bg-[#FEF2F2] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {filteredBuckets.length === 0 && (
                        <tr>
                          <td colSpan={5} className="py-10 text-center text-[13px] text-[#6B7280]">
                            No buckets match &ldquo;{bucketSearch}&rdquo;.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        ) : bucketTab === 'objects' ? (
          /* OBJECTS SUB-TAB (R2 Mockup) */
          <div className="space-y-5">
            {/* 3-Column Summary Row */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-white border border-[#E5E7EB] rounded-lg px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                <div className="text-[12.5px] font-medium text-[#6B7280]">Objects</div>
                <div className="text-[22px] font-semibold tracking-tight text-[#1D1F20] mt-2 tabular-nums">
                  {objectCountDisplay} {objectCountDisplay === 1 ? 'file' : 'files'}
                </div>
              </div>

              <div className="bg-white border border-[#E5E7EB] rounded-lg px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                <div className="text-[12.5px] font-medium text-[#6B7280]">Storage Used</div>
                <div className="flex items-baseline gap-1.5 mt-2 tabular-nums">
                  <span className="text-[22px] font-semibold tracking-tight text-[#1D1F20]">
                    {formatBytes(usedBytes)}
                  </span>
                  <span className="text-[13px] text-[#6B7280]">/ {limitLabel}</span>
                </div>
                <div className="mt-2.5 h-1.5 w-full rounded-full bg-[#F3F4F6] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#F6821F] transition-all duration-300"
                    style={{ width: `${usagePct}%` }}
                  />
                </div>
              </div>

              <div className="bg-white border border-[#E5E7EB] rounded-lg px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                <div className="text-[12.5px] font-medium text-[#6B7280]">Bucket Access</div>
                <div className="flex items-center gap-2 mt-2">
                  <span className="text-[22px] font-semibold tracking-tight text-[#1D1F20]">
                    {activeBucket.isPublic ? 'Public Read' : 'Private'}
                  </span>
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      activeBucket.isPublic ? 'bg-[#22C55E]' : 'bg-[#9CA3AF]'
                    }`}
                  />
                </div>
              </div>
            </div>

            {/* Full-width Object Browser Card */}
            <div
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                if (e.dataTransfer.files) handleUploadFiles(e.dataTransfer.files);
              }}
              className={`bg-white border rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)] transition-colors ${
                dragOver ? 'border-[#F6821F] ring-2 ring-[#F6821F]/20' : 'border-[#E5E7EB]'
              }`}
            >
              {/* Toolbar Header */}
              <div className="px-4 py-3 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 text-[13px] min-w-0 flex-wrap">
                  <Folder size={15} className="text-[#4B5563] shrink-0 mr-0.5" />
                  <button
                    type="button"
                    onClick={() => setCurrentPrefix('')}
                    className="font-semibold text-[#1D1F20] hover:text-[#0051C3] transition-colors"
                  >
                    root
                  </button>
                  <span className="text-[#9CA3AF]">/</span>
                  {getBreadcrumbs().map((bc, idx) => (
                    <React.Fragment key={idx}>
                      <button
                        type="button"
                        onClick={() => setCurrentPrefix(bc.prefix)}
                        className="font-medium text-[#0051C3] hover:underline"
                      >
                        {bc.name}
                      </button>
                      <span className="text-[#9CA3AF]">/</span>
                    </React.Fragment>
                  ))}
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <div className="relative flex-1 sm:w-56">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9CA3AF]" />
                    <input
                      type="text"
                      placeholder="Search objects..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="cf-input h-8 pl-9 pr-3 text-[13px]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setSortAsc((prev) => !prev)}
                    title={sortAsc ? 'Sorted A-Z' : 'Sorted Z-A'}
                    className="w-8 h-8 rounded-md border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] flex items-center justify-center text-[#4B5563] transition-colors shrink-0"
                  >
                    <ArrowUpDown size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => fetchFiles(activeBucket.id, currentPrefix)}
                    title="Refresh objects"
                    className="w-8 h-8 rounded-md border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] flex items-center justify-center text-[#4B5563] transition-colors shrink-0"
                  >
                    <RefreshCw size={14} className={filesLoading ? 'animate-spin' : ''} />
                  </button>
                </div>
              </div>

              {/* Objects Table */}
              {filesLoading ? (
                <div className="flex items-center justify-center py-16 gap-2.5 text-[#6B7280]">
                  <Loader2 size={16} className="animate-spin text-[#F6821F]" />
                  <span className="text-[13px]">Loading objects...</span>
                </div>
              ) : displayItems.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="cf-table">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Type</th>
                        <th>Size</th>
                        <th>Last Modified</th>
                        <th className="text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayItems.map((item, idx) => (
                        <tr key={`${item.key}-${idx}`} className="hover:bg-[#FAFBFB] transition-colors">
                          <td>
                            <button
                              type="button"
                              onClick={() => item.isFolder ? setCurrentPrefix(item.key) : handleOpenPreview(item)}
                              className="inline-flex items-center gap-2.5 text-[13px] font-medium text-[#0051C3] hover:underline max-w-[320px] truncate"
                            >
                              {getFileTypeIcon(item)}
                              <span className="truncate">{item.isFolder ? `${item.name}/` : item.name}</span>
                            </button>
                          </td>
                          <td className="text-[13px] text-[#4B5563] font-mono text-[12px]">
                            {item.isFolder ? 'Folder' : (item.contentType || 'application/octet-stream')}
                          </td>
                          <td className="text-[13px] text-[#374151] tabular-nums whitespace-nowrap">
                            {item.isFolder ? '—' : formatBytes(item.size)}
                          </td>
                          <td className="text-[13px] text-[#4B5563] whitespace-nowrap">
                            {item.isFolder ? '—' : formatModifiedDate(item.updatedAt)}
                          </td>
                          <td className="text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-3 text-[12.5px]">
                              {item.isFolder ? (
                                <button
                                  type="button"
                                  onClick={() => setCurrentPrefix(item.key)}
                                  className="inline-flex items-center gap-1 text-[#4B5563] hover:text-[#1D1F20] font-medium transition-colors"
                                >
                                  <Eye size={13} />
                                  <span>View</span>
                                </button>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenPreview(item)}
                                    className="inline-flex items-center gap-1 text-[#4B5563] hover:text-[#1D1F20] font-medium transition-colors"
                                  >
                                    <Eye size={13} />
                                    <span>Preview</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleCopyDirectLink(item)}
                                    className="inline-flex items-center gap-1 text-[#4B5563] hover:text-[#0051C3] font-medium transition-colors"
                                  >
                                    {copiedText === item.key ? (
                                      <>
                                        <Check size={13} className="text-[#16A34A]" />
                                        <span className="text-[#16A34A]">Copied</span>
                                      </>
                                    ) : (
                                      <>
                                        <Link2 size={13} />
                                        <span>Copy URL</span>
                                      </>
                                    )}
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDeleteFile(item.key)}
                                disabled={!canWrite}
                                className="inline-flex items-center gap-1 text-[#4B5563] hover:text-[#DC2626] disabled:opacity-40 disabled:cursor-not-allowed font-medium transition-colors"
                              >
                                <Trash2 size={13} />
                                <span>Delete</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="py-12 px-6 text-center">
                  <Folder size={28} className="mx-auto text-[#D1D5DB] mb-2.5" />
                  <div className="text-[14px] font-medium text-[#374151]">
                    {searchQuery.trim() ? 'No matching objects found' : 'This folder is empty'}
                  </div>
                  <p className="text-[12.5px] text-[#6B7280] mt-1">
                    {searchQuery.trim()
                      ? `No objects match "${searchQuery}".`
                      : 'Upload files using the button above or drop them below.'}
                  </p>
                </div>
              )}

              {/* Bottom Dashed Dropzone */}
              <div className="p-4 border-t border-[#F3F4F6]">
                <button
                  type="button"
                  onClick={() => canWrite && fileInputRef.current?.click()}
                  disabled={!canWrite || uploading}
                  className={`w-full rounded-lg border border-dashed px-4 py-4 flex items-center justify-center gap-2 text-[13px] font-medium transition-colors ${
                    dragOver
                      ? 'border-[#F6821F] bg-[#FFF4ED] text-[#C25700]'
                      : 'border-[#D1D5DB] bg-[#FAFBFB] text-[#4B5563] hover:border-[#F6821F] hover:bg-[#FFF9F4] hover:text-[#1D1F20]'
                  } disabled:opacity-60 disabled:cursor-not-allowed`}
                >
                  {uploading ? (
                    <Loader2 size={16} className="animate-spin text-[#F6821F]" />
                  ) : (
                    <CloudUpload size={16} className="text-[#6B7280]" />
                  )}
                  <span>
                    {uploading ? 'Uploading files...' : 'Drag and drop files here to upload'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        ) : bucketTab === 'keys' ? (
          /* ACCESS KEYS & S3 SUB-TAB */
          <div className="space-y-5">
            <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
              <div className="px-5 py-4 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-md bg-[#FFF4ED] border border-[#F6821F]/20 flex items-center justify-center">
                    <KeyRound size={15} className="text-[#F6821F]" />
                  </div>
                  <div>
                    <h2 className="text-[15px] font-semibold text-[#1D1F20]">Native MinIO S3 Credentials</h2>
                    <p className="text-[12.5px] text-[#6B7280]">
                      Use these path-style S3 credentials with AWS SDK, Rclone, or any S3-compatible client.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11.5px] font-semibold bg-[#DCFCE7] text-[#15803D] whitespace-nowrap">
                    {limitLabel} Storage
                  </span>
                  {canWrite && s3Credentials && (
                    <button
                      type="button"
                      onClick={handleRotateS3Credentials}
                      disabled={rotatingS3}
                      className="cf-btn-secondary cf-btn-sm border-[#FECACA] text-[#DC2626] hover:bg-[#FEF2F2] whitespace-nowrap"
                    >
                      <RefreshCw size={13} className={rotatingS3 ? 'animate-spin' : ''} />
                      <span>{rotatingS3 ? 'Rotating...' : 'Rotate Keys'}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="p-5 space-y-5">
                {/* Quota Progress Bar */}
                {s3Credentials && (
                  <div className="rounded-lg bg-[#FAFBFB] border border-[#E5E7EB] px-4 py-3 space-y-2">
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span className="text-[#4B5563] font-medium">Bucket Storage Quota</span>
                      <span className="font-semibold text-[#1D1F20] tabular-nums">
                        {formatBytes(s3Credentials.sizeUsedBytes)} / {s3Credentials.sizeLimitFormatted}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#E5E7EB] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#F6821F] transition-all duration-300"
                        style={{ width: `${usagePct}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Fields Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[
                    { label: 'S3 Endpoint', value: s3Credentials?.endpoint || getDomainUrl('s3'), id: 'endpoint' },
                    { label: 'S3 Bucket (Physical Name)', value: s3Credentials?.physicalBucketName || activeBucket.name, id: 'bucketName' },
                    { label: 'Region', value: s3Credentials?.region || 'us-east-1', id: 'region' },
                    { label: 'Access Key ID', value: s3Credentials?.accessKey || 'Loading...', id: 'accessKey' },
                  ].map(({ label, value, id }) => (
                    <div key={id} className="space-y-1.5">
                      <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                        {label}
                      </label>
                      <div className="flex items-center gap-2 rounded-md bg-[#FAFBFB] border border-[#E5E7EB] px-3 h-9">
                        <code className="flex-1 text-[12.5px] font-mono text-[#1D1F20] truncate">
                          {value}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopy(value, id)}
                          className="text-[#6B7280] hover:text-[#1D1F20] transition-colors shrink-0"
                          title={`Copy ${label}`}
                        >
                          {copiedText === id ? <Check size={14} className="text-[#16A34A]" /> : <Copy size={14} />}
                        </button>
                      </div>
                    </div>
                  ))}

                  {/* Secret Key */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                      Secret Access Key
                    </label>
                    <div className="flex items-center gap-2 rounded-md bg-[#FAFBFB] border border-[#E5E7EB] px-3 h-9">
                      <input
                        type={showSecret ? 'text' : 'password'}
                        readOnly
                        value={s3Credentials?.secretKey || ''}
                        placeholder="Loading..."
                        className="flex-1 text-[12.5px] font-mono text-[#1D1F20] bg-transparent border-0 outline-none min-w-0"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSecret((prev) => !prev)}
                        className="text-[#6B7280] hover:text-[#1D1F20] transition-colors shrink-0"
                        title={showSecret ? 'Hide secret' : 'Show secret'}
                      >
                        {showSecret ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopy(s3Credentials?.secretKey || '', 'secret')}
                        className="text-[#6B7280] hover:text-[#1D1F20] transition-colors shrink-0"
                        title="Copy Secret Key"
                      >
                        {copiedText === 'secret' ? <Check size={14} className="text-[#16A34A]" /> : <Copy size={14} />}
                      </button>
                    </div>
                  </div>

                  {/* Team API Key */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                      KH Cloud API Key (REST)
                    </label>
                    <div className="flex items-center gap-2 rounded-md bg-[#FAFBFB] border border-[#E5E7EB] px-3 h-9">
                      <code className="flex-1 text-[12.5px] font-mono text-[#1D1F20] truncate">
                        {teamApiKey ? `${teamApiKey.substring(0, 22)}...` : 'No team key found'}
                      </code>
                      {teamApiKey && (
                        <button
                          type="button"
                          onClick={() => handleCopy(teamApiKey, 'apikey')}
                          className="text-[#6B7280] hover:text-[#1D1F20] transition-colors shrink-0"
                          title="Copy REST API Key"
                        >
                          {copiedText === 'apikey' ? <Check size={14} className="text-[#16A34A]" /> : <Copy size={14} />}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : bucketTab === 'sdk' ? (
          /* SDK INTEGRATION SUB-TAB */
          <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
            <div className="px-5 py-4 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-md bg-[#FFF4ED] border border-[#F6821F]/20 flex items-center justify-center">
                  <Code size={15} className="text-[#F6821F]" />
                </div>
                <div>
                  <h2 className="text-[15px] font-semibold text-[#1D1F20]">SDK Integration</h2>
                  <p className="text-[12.5px] text-[#6B7280]">
                    Ready-to-run snippets pre-filled with your bucket credentials and endpoints.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(getSdkSnippet(), 'sdk')}
                className="cf-btn-secondary cf-btn-sm whitespace-nowrap"
              >
                {copiedText === 'sdk' ? (
                  <>
                    <Check size={13} className="text-[#16A34A]" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy size={13} />
                    <span>Copy Snippet</span>
                  </>
                )}
              </button>
            </div>

            <div className="px-5 border-b border-[#E5E7EB] flex items-center gap-1 overflow-x-auto bg-[#FAFBFB]">
              {([
                { id: 'curl', label: 'cURL / REST' },
                { id: 'node', label: 'Node.js' },
                { id: 'python', label: 'Python' },
                { id: 'go', label: 'Go' },
                { id: 'rust', label: 'Rust' },
              ] as const).map((lang) => {
                const isSelected = sdkLanguage === lang.id;
                return (
                  <button
                    key={lang.id}
                    type="button"
                    onClick={() => setSdkLanguage(lang.id)}
                    className={`relative px-3.5 py-2.5 text-[13px] font-medium whitespace-nowrap transition-colors border-b-2 ${
                      isSelected
                        ? 'border-[#F6821F] text-[#C25700] font-semibold'
                        : 'border-transparent text-[#6B7280] hover:text-[#1D1F20]'
                    }`}
                  >
                    {lang.label}
                  </button>
                );
              })}
            </div>

            <div className="p-5">
              <pre className="bg-[#FAFBFB] border border-[#E5E7EB] rounded-lg p-4 text-[12.5px] font-mono text-[#1D1F20] overflow-x-auto leading-relaxed m-0">
                {getSdkSnippet()}
              </pre>
            </div>
          </div>
        ) : (
          /* SETTINGS SUB-TAB */
          <div className="space-y-5">
            <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
              <div className="px-5 py-4 border-b border-[#E5E7EB] flex items-center gap-2.5">
                <Settings size={16} className="text-[#4B5563]" />
                <h2 className="text-[15px] font-semibold text-[#1D1F20]">Bucket Configuration</h2>
              </div>
              <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Bucket Name</div>
                  <div className="text-[13.5px] font-medium text-[#1D1F20] font-mono">{activeBucket.name}</div>
                </div>
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Access Policy</div>
                  <div className="flex items-center gap-2">
                    {activeBucket.isPublic ? (
                      <Globe size={14} className="text-[#16A34A]" />
                    ) : (
                      <Lock size={14} className="text-[#6B7280]" />
                    )}
                    <span className="text-[13.5px] font-medium text-[#1D1F20]">
                      {activeBucket.isPublic ? 'Public Read (Anonymous HTTP allowed)' : 'Private (Signed URL or API key required)'}
                    </span>
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Physical S3 Name</div>
                  <div className="text-[13.5px] font-medium text-[#1D1F20] font-mono">
                    {s3Credentials?.physicalBucketName || activeBucket.name}
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Region</div>
                  <div className="text-[13.5px] font-medium text-[#1D1F20]">{activeRegion}</div>
                </div>
              </div>
            </div>

            <div className="bg-white border border-[#FECACA] rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-[#FEE2E2] bg-[#FEF2F2]/50 flex items-center gap-2.5">
                <ShieldAlert size={16} className="text-[#DC2626]" />
                <h2 className="text-[15px] font-semibold text-[#991B1B]">Danger Zone</h2>
              </div>
              <div className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <div className="text-[13.5px] font-semibold text-[#1D1F20]">Delete this bucket</div>
                  <p className="text-[12.5px] text-[#6B7280] mt-0.5">
                    Permanently remove <span className="font-mono font-medium text-[#374151]">{activeBucket.name}</span>. All objects must be deleted first.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteBucket(activeBucket.id)}
                  disabled={!canDelete}
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-md bg-[#DC2626] hover:bg-[#B91C1C] disabled:bg-[#F3F4F6] disabled:text-[#9CA3AF] text-white text-[13px] font-medium transition-colors shrink-0 disabled:cursor-not-allowed"
                >
                  <Trash2 size={14} />
                  <span>Delete Bucket</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Create Bucket Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4">
          <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 max-w-md w-full shadow-xl">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3 className="text-[16px] font-semibold text-[#1D1F20]">Create Storage Bucket</h3>
                <p className="text-[13px] text-[#6B7280] mt-0.5">Provision S3-compatible file storage.</p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="text-[#6B7280] hover:text-[#1D1F20] p-1 rounded-md"
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleCreateBucket} className="space-y-4">
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] block mb-1.5">
                  Bucket Name
                </label>
                <input
                  type="text"
                  required
                  value={bucketName}
                  onChange={(e) => setBucketName(e.target.value.toLowerCase().replace(/[^a-z0-9.-]/g, ''))}
                  placeholder="assets-archive"
                  className="cf-input h-9 px-3 text-[13px]"
                />
              </div>
              <div className="flex items-center justify-between px-3.5 py-3 rounded-lg bg-[#FAFBFB] border border-[#E5E7EB]">
                <div>
                  <div className="text-[13px] font-semibold text-[#1D1F20]">Public Bucket</div>
                  <div className="text-[12px] text-[#6B7280] mt-0.5">Allow anonymous HTTP file reads</div>
                </div>
                <input
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                  className="w-4 h-4 cursor-pointer accent-[#F6821F]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="cf-btn-secondary">
                  Cancel
                </button>
                <button type="submit" className="cf-btn-primary">
                  Create Bucket
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Folder Modal */}
      {folderCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4">
          <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 max-w-md w-full shadow-xl">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3 className="text-[16px] font-semibold text-[#1D1F20]">Create Virtual Folder</h3>
                <p className="text-[13px] text-[#6B7280] mt-0.5">Add a logical subdirectory prefix inside this bucket.</p>
              </div>
              <button
                type="button"
                onClick={() => setFolderCreateOpen(false)}
                className="text-[#6B7280] hover:text-[#1D1F20] p-1 rounded-md"
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleCreateFolder} className="space-y-4">
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] block mb-1.5">
                  Folder Name
                </label>
                <input
                  type="text"
                  required
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value.replace(/[^a-zA-Z0-9_-]/g, ''))}
                  placeholder="e.g. photos"
                  className="cf-input h-9 px-3 text-[13px]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setFolderCreateOpen(false)} className="cf-btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={uploading} className="cf-btn-primary">
                  {uploading && <Loader2 size={13} className="animate-spin" />}
                  <span>Create Folder</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* File Preview Modal */}
      {previewFile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4">
          <div className="bg-white border border-[#E5E7EB] rounded-xl w-full max-w-xl max-h-[85vh] overflow-hidden flex flex-col shadow-xl">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E5E7EB] shrink-0">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[#1D1F20] min-w-0">
                <FileIcon size={15} className="text-[#F6821F] shrink-0" />
                <span className="truncate font-mono">{previewFile.key}</span>
              </div>
              <button
                type="button"
                onClick={() => { setPreviewFile(null); setPreviewUrl(''); }}
                className="text-[#6B7280] hover:text-[#1D1F20] p-1 rounded-md"
              >
                <X size={16} />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-5 flex items-center justify-center min-h-[280px] bg-[#FAFBFB]">
              {previewFile.contentType?.startsWith('image/') ? (
                <img src={previewUrl} alt={previewFile.key} className="max-h-[420px] max-w-full object-contain rounded-lg border border-[#E5E7EB]" />
              ) : previewFile.contentType === 'application/pdf' ? (
                <iframe src={previewUrl} title={previewFile.key} className="w-full h-[420px] rounded-lg border border-[#E5E7EB] bg-white" />
              ) : previewFile.contentType?.startsWith('video/') ? (
                <video src={previewUrl} controls className="max-h-[380px] w-full rounded-lg" />
              ) : previewFile.contentType?.startsWith('audio/') ? (
                <div className="w-full py-6 flex flex-col items-center gap-4">
                  <audio src={previewUrl} controls className="w-full" />
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3 text-[#6B7280] py-8">
                  <FileIcon size={44} className="text-[#F6821F]/40" />
                  <span className="text-[13.5px] text-[#1D1F20] font-medium">{previewFile.key}</span>
                  <span className="text-[11.5px] font-mono text-[#6B7280]">{previewFile.contentType}</span>
                  <a href={previewUrl} download className="cf-btn-primary mt-2 no-underline">
                    <Download size={14} />
                    <span>Download File</span>
                  </a>
                </div>
              )}
            </div>
            <div className="px-5 py-3 border-t border-[#E5E7EB] flex items-center justify-between text-[12px] text-[#6B7280] font-mono shrink-0">
              <span>Size: {formatBytes(previewFile.size)}</span>
              <span>{previewFile.contentType || 'application/octet-stream'}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
