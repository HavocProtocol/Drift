import Foundation
import AVFoundation
import ImageIO

struct DriftError: LocalizedError {
    let message: String
    init(_ text: String) { message = text }
    var errorDescription: String? { message }
}

enum Audio {
    static let pcm: [String:Any] = [
        AVFormatIDKey:kAudioFormatLinearPCM, AVSampleRateKey:44100, AVNumberOfChannelsKey:2,
        AVLinearPCMBitDepthKey:16, AVLinearPCMIsFloatKey:false,
        AVLinearPCMIsBigEndianKey:false, AVLinearPCMIsNonInterleaved:false
    ]
    // Decode the first audio track of an audio or video file to the studio format.
    static func decode(_ input: URL, to wav: URL) async throws {
        let asset = AVURLAsset(url:input)
        guard let track = try await asset.loadTracks(withMediaType:.audio).first else {
            throw DriftError("Choose a file with an audio track supported by iOS.")
        }
        let reader = try AVAssetReader(asset:asset)
        // Mixing to the requested format also resamples 48 kHz video and mono recordings.
        let source = AVAssetReaderAudioMixOutput(audioTracks:[track],audioSettings:pcm)
        guard reader.canAdd(source) else { throw DriftError("Unsupported audio format.") }
        reader.add(source)
        guard reader.startReading() else { throw DriftError("Cannot open this track.") }
        defer { reader.cancelReading() }
        let output = try AVAudioFile(forWriting:wav,settings:pcm,commonFormat:.pcmFormatInt16,interleaved:true)
        while let sample = source.copyNextSampleBuffer() {
            let n = CMSampleBufferGetNumSamples(sample)
            if n == 0 { continue }
            guard output.length + Int64(n) <= 44100*600 else { throw DriftError("Choose a track up to 10 minutes long.") }
            guard let buffer = AVAudioPCMBuffer(pcmFormat:output.processingFormat,frameCapacity:AVAudioFrameCount(n)) else {
                throw DriftError("Not enough memory to open this track.")
            }
            buffer.frameLength = AVAudioFrameCount(n)
            guard CMSampleBufferCopyPCMDataIntoAudioBufferList(sample,at:0,frameCount:Int32(n),into:buffer.mutableAudioBufferList) == noErr else {
                throw DriftError("Cannot decode this audio file.")
            }
            try output.write(from:buffer)
        }
        guard reader.status == .completed, output.length > 2205 else { throw DriftError("The audio is incomplete.") }
    }

    static func encode(_ raw: URL, _ output: URL, kbps: Int) throws {
        if output.pathExtension == "mp3" {
            guard drift_mp3(raw.path,output.path,Int32(kbps)) == 0 else { throw DriftError("MP3 encoding failed.") }
            return
        }
        var settings = pcm
        if output.pathExtension == "m4a" {
            settings = [AVFormatIDKey:kAudioFormatMPEG4AAC,AVSampleRateKey:44100,AVNumberOfChannelsKey:2,AVEncoderBitRateKey:kbps*1000]
        } else if output.pathExtension == "flac" {
            settings = [AVFormatIDKey:kAudioFormatFLAC,AVSampleRateKey:44100,AVNumberOfChannelsKey:2,AVEncoderBitDepthHintKey:16]
        }
        let audio = try AVAudioFile(forWriting:output,settings:settings,commonFormat:.pcmFormatInt16,interleaved:true)
        let handle = try FileHandle(forReadingFrom:raw)
        defer { try? handle.close() }
        guard let buf = AVAudioPCMBuffer(pcmFormat:audio.processingFormat,frameCapacity:32768) else {
            throw DriftError("Cannot allocate the output buffer.")
        }
        while let bytes = try handle.read(upToCount:32768*4), !bytes.isEmpty {
            guard bytes.count%4 == 0 else { throw DriftError("Incomplete audio frame.") }
            buf.frameLength = AVAudioFrameCount(bytes.count/4)
            bytes.copyBytes(to:buf.mutableAudioBufferList.pointee.mBuffers.mData!.assumingMemoryBound(to:UInt8.self),count:bytes.count)
            try audio.write(from:buf)
        }
    }
}

final class Video {
    private let writer: AVAssetWriter
    private let input: AVAssetWriterInput
    private let pixels: AVAssetWriterInputPixelBufferAdaptor
    private let width: Int
    private let height: Int
    private var count: Int64 = 0
    let url: URL
    private let fps: Int32
    init(_ url: URL, width: Int,height: Int, rate: Int, bitrate: Int) throws {
        let short = min(width,height)
        guard short >= 240, max(width,height) <= 3840, width % 2 == 0, height % 2 == 0, width*height <= 3840*2160 else { throw DriftError("Invalid video dimensions.") }
        fps = Int32(rate)
        self.width = width; self.height = height; self.url = url
        writer = try AVAssetWriter(outputURL:url,fileType:.mp4)
        // All supported frame rates divide 600 exactly. Avoid B-frame
        // pre-roll when the silent clip is remuxed with the AAC track.
        writer.movieTimeScale = 600
        let settings: [String:Any] = [
            AVVideoCodecKey:AVVideoCodecType.h264, AVVideoWidthKey:width, AVVideoHeightKey:height,
            AVVideoCompressionPropertiesKey:[AVVideoAverageBitRateKey:bitrate*1000,
                                              AVVideoAllowFrameReorderingKey:false,
                                              AVVideoExpectedSourceFrameRateKey:rate,AVVideoMaxKeyFrameIntervalKey:rate*2]
        ]
        input = AVAssetWriterInput(mediaType:.video,outputSettings:settings)
        input.mediaTimeScale = 600
        let attrs: [String:Any] = [kCVPixelBufferPixelFormatTypeKey as String:kCVPixelFormatType_32BGRA,
                                    kCVPixelBufferWidthKey as String:width,kCVPixelBufferHeightKey as String:height,
                                    kCVPixelBufferIOSurfacePropertiesKey as String:[String:String]()]
        pixels = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput:input,sourcePixelBufferAttributes:attrs)
        guard writer.canAdd(input) else { throw DriftError("H.264 encoding is unavailable.") }
        writer.add(input)
        guard writer.startWriting() else { throw DriftError("Couldn’t start video encoding.") }
        writer.startSession(atSourceTime:.zero)
    }
    func append(_ image: CGImage) async throws {
        guard image.width == width && image.height == height else { throw DriftError("Video dimensions changed.") }
        let deadline = Date().addingTimeInterval(30)
        while !input.isReadyForMoreMediaData {
            guard writer.status == .writing, Date() < deadline else { throw DriftError("Video encoding stopped.") }
            try await Task.sleep(nanoseconds:4_000_000)
        }
        var pixel: CVPixelBuffer?
        guard let pool = pixels.pixelBufferPool, CVPixelBufferPoolCreatePixelBuffer(nil,pool,&pixel) == kCVReturnSuccess,
              let pixel else { throw DriftError("Cannot allocate a video frame.") }
        CVPixelBufferLockBaseAddress(pixel,[])
        let flags = CGBitmapInfo.byteOrder32Little.rawValue | CGImageAlphaInfo.premultipliedFirst.rawValue
        let context = CGContext(data:CVPixelBufferGetBaseAddress(pixel),width:width,height:height,bitsPerComponent:8,
            bytesPerRow:CVPixelBufferGetBytesPerRow(pixel),space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:flags)
        context?.draw(image,in:CGRect(x:0,y:0,width:width,height:height))
        CVPixelBufferUnlockBaseAddress(pixel,[])
        guard context != nil, pixels.append(pixel,withPresentationTime:CMTime(value:count,timescale:fps)) else {
            throw DriftError("Couldn’t write the video frame.")
        }
        count += 1
    }
    func finish(audio: URL, output: URL) async throws {
        input.markAsFinished()
        writer.endSession(atSourceTime:CMTime(value:count,timescale:fps))
        await writer.finishWriting()
        guard writer.status == .completed else { throw DriftError("The video couldn’t be finalized.") }
        let composition = AVMutableComposition()
        for (file,type) in [(url,AVMediaType.video),(audio,AVMediaType.audio)] {
            let asset = AVURLAsset(url:file)
            guard let source = try await asset.loadTracks(withMediaType:type).first,
                  let dest = composition.addMutableTrack(withMediaType:type,preferredTrackID:kCMPersistentTrackID_Invalid) else {
                throw DriftError("The video is missing a track.")
            }
            let range = try await source.load(.timeRange)
            try dest.insertTimeRange(range,of:source,at:.zero)
        }
        guard let mux = AVAssetExportSession(asset:composition,presetName:AVAssetExportPresetPassthrough) else {
            throw DriftError("MP4 output is unavailable.")
        }
        mux.outputFileType = .mp4
        mux.outputURL = output
        mux.shouldOptimizeForNetworkUse = true
        await mux.export()
        guard mux.status == .completed else { throw DriftError("MP4 encoding failed.") }
    }
    func cancel() { if writer.status == .writing { writer.cancelWriting() } }
}

// JS awaits each chunk. Only one uncompressed video frame is allocated at a time.
actor Mix {
    let folder: URL
    let raw: URL
    let file: URL
    let inside: Bool
    let name: String
    private var handle: FileHandle?
    private var video: Video?
    private let fps, videoKbps, audioKbps: Int
    private var cancelled = false
    init(_ m: Message) throws {
        let ext = m.text("format")
        let rate = m["fps"] as? Int ?? 30
        fps = [24,30,60].contains(rate) ? rate : 30
        let kbps = m["audioKbps"] as? Int ?? (ext == "mp3" ? 320 : 256)
        audioKbps = [128,192,256,320].contains(kbps) ? kbps : 256
        videoKbps = min(60000,max(500,m["videoKbps"] as? Int ?? 5500))
        inside = m["inside"] as? Bool == true
        guard (inside ? ["mp3","mp4"] : ["wav","mp3","flac","mp4","m4a"]).contains(ext) else { throw DriftError("Invalid format.") }
        name = String(m.text("name").prefix(120))
        folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at:folder,withIntermediateDirectories:true)
        raw = folder.appendingPathComponent("mix.pcm")
        try Data().write(to:raw)
        handle = try FileHandle(forWritingTo:raw)
        let title = name.components(separatedBy:CharacterSet(charactersIn:"/\\:").union(.controlCharacters)).joined(separator:"-")
        file = folder.appendingPathComponent(String(title.prefix(45))+" - Drift."+ext)
    }
    func chunk(_ m: Message) async throws {
        guard !cancelled, let bytes = Data(base64Encoded:m.text("data")) else { throw DriftError("Invalid media chunk.") }
        if m.text("op") == "pcm" {
            guard let handle, bytes.count % 4 == 0 else { throw DriftError("Invalid audio chunk.") }
            try handle.write(contentsOf:bytes)
        } else {
            guard file.pathExtension == "mp4",m.text("codec") == "mjpeg",
                  let source = CGImageSourceCreateWithData(bytes as CFData,nil),let image = CGImageSourceCreateImageAtIndex(source,0,nil) else {
                throw DriftError("Couldn’t read a video frame.")
            }
            if video == nil { video = try Video(folder.appendingPathComponent("silent.mp4"),width:image.width,height:image.height,rate:fps,bitrate:videoKbps) }
            try await video!.append(image)
        }
    }
    func finish() async throws -> URL {
        guard let handle, try handle.offset() > 0, !cancelled else { throw DriftError("Empty export.") }
        try handle.close()
        self.handle = nil
        if file.pathExtension == "mp4" {
            guard let video else { throw DriftError("No frames received.") }
            let audio = folder.appendingPathComponent("track.m4a")
            try Audio.encode(raw,audio,kbps:audioKbps)
            try await video.finish(audio:audio,output:file)
        } else { try Audio.encode(raw,file,kbps:audioKbps) }
        guard !cancelled else { throw DriftError("Export canceled.") }
        return file
    }
    func discard() {
        cancelled = true
        video?.cancel()
        try? handle?.close()
        try? FileManager.default.removeItem(at:folder)
    }
}
