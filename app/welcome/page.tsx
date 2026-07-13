import Link from 'next/link';

export default function WelcomePage() {
  return (
    <div className="relative min-h-screen bg-gradient-to-br from-gray-100 to-[#f9f8e5] flex items-center justify-center p-4">
      <div className="bg-white border-2 border-black rounded-3xl shadow-lg p-8 w-full max-w-lg">
        <div className="text-center mb-6">
          <Link href="/" className="text-4xl font-bold">Lokeet</Link>
          <h1 className="text-2xl font-bold text-gray-900 mt-3">You&apos;re all set!</h1>
          <p className="text-gray-500 text-sm mt-1">The Chrome Extension is installed. Here&apos;s how it works.</p>
        </div>

        <div className="space-y-4 mb-8">
          <div className="border-2 border-gray-100 rounded-xl p-4">
            <div className="flex items-start gap-3">
              <div className="w-7 h-7 rounded-full bg-gray-900 text-white flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">1</div>
              <div>
                <p className="font-semibold text-gray-900 text-sm">Pin it to your toolbar</p>
                <p className="text-xs text-gray-500 mt-0.5">Click the puzzle-piece icon in Chrome&apos;s toolbar, then the pin next to Lokeet so it&apos;s always one click away.</p>
              </div>
            </div>
          </div>
          <div className="border-2 border-gray-100 rounded-xl p-4">
            <div className="flex items-start gap-3">
              <div className="w-7 h-7 rounded-full bg-gray-900 text-white flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">2</div>
              <div>
                <p className="font-semibold text-gray-900 text-sm">Save spots as you scroll</p>
                <p className="text-xs text-gray-500 mt-0.5">Browse Instagram or TikTok, and when you find a place, event, or spot you love, click the Lokeet icon to save it instantly.</p>
              </div>
            </div>
          </div>
          <div className="border-2 border-gray-100 rounded-xl p-4">
            <div className="flex items-start gap-3">
              <div className="w-7 h-7 rounded-full bg-gray-900 text-white flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">3</div>
              <div>
                <p className="font-semibold text-gray-900 text-sm">View &amp; share on lokeet.io</p>
                <p className="text-xs text-gray-500 mt-0.5">Every save syncs to your dashboard here on the website, where you can organize it into lists and share a public profile with friends.</p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <Link
            href="/signup"
            className="w-full text-center bg-white text-gray-900 font-semibold py-3 rounded-lg shadow-lg hover:bg-gray-50 transition-colors duration-300 border-2 border-gray-900"
          >
            Create your free account
          </Link>
          <Link href="/login" className="w-full text-center text-sm text-gray-500 hover:text-gray-700 transition-colors">
            Already have an account? Log in
          </Link>
        </div>
      </div>
    </div>
  );
}
